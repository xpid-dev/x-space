/**
 * Pure, headless movement engine.
 *
 * Every transition takes a `GameState` and returns a new one — no mutation,
 * no DOM, no Svelte, no wall-clock. Dice come from the serializable mulberry32
 * PRNG stored in `GameState.rngState`, or from injected `dice` values in tests
 * and the E2E seam, so every game is reproducible.
 */
import {
	BLACK_HOLE_FUEL_COST,
	BLACK_HOLE_INDEX,
	BOARD,
	BOARD_SIZE,
	EARTH_GRANT,
	EARTH_INDEX,
	MAX_OUTPOSTS,
	OUTPOST_COST,
	PROPERTY_GROUPS,
	QUICK_START_DEALS,
	STARBASE_COST,
	START_CREDITS,
	spaceAt,
	TURN_LIMIT_ROUNDS,
	WARP_DISTANCE,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
	wrap,
} from "./board";
import {
	createDecks,
	discardCard,
	drawCard,
	drawForced,
	ESCAPE_THRUSTERS_KEY,
	escapeThrusterId,
	shuffleIds,
} from "./cards";
import {
	buildingLevel,
	canBuildOn,
	computeRent,
	galaxiesOwned,
	isMortgaged,
	mortgageValue,
	netWorth,
	outpostsOwned,
	ownerOf,
	ownsFullPair,
	sellRefund,
	takeoverPrice,
	unmortgageCost,
} from "./economy";
import { randomSeed, rollDie } from "./rng";
import type {
	BlackHoleEscape,
	CardDeck,
	CardDef,
	DiceResult,
	GamePhase,
	GameState,
	LandingOutcome,
	LogEntry,
	LogKind,
	MoveSummary,
	PendingAction,
	Player,
	ShipColorId,
	ShipIconId,
	ShipSetup,
	SpeedModifiers,
} from "./types";

/** Activity log is capped so long matches don't grow state unboundedly. */
const LOG_LIMIT = 60;

/** Default hotseat roster (the Setup screen can override names/colors/icons). */
const DEFAULT_NAMES = ["Nova", "Vega", "Rigel", "Lyra"] as const;
const SHIP_COLORS: readonly ShipColorId[] = ["cyan", "magenta", "amber", "lime"];

/** Default ship silhouettes per slot — exported so the E2E seam can stage crews. */
export const DEFAULT_SHIP_ICONS: readonly ShipIconId[] = ["rocket", "satellite", "orbit", "radar"];

export interface CreateGameOptions {
	/** Inject a PRNG seed for deterministic games (tests, E2E). */
	readonly seed?: number;
	/** Custom captains from the Setup screen (name, color, icon per slot). */
	readonly players?: readonly ShipSetup[];
	/** Optional Fast-Pace Modifiers — every flag defaults OFF unless set. */
	readonly modifiers?: Partial<SpeedModifiers>;
}

export interface RollOptions {
	/** Test seam: force exact dice values instead of drawing from the PRNG. */
	readonly dice?: readonly [number, number];
	/** Test seam: force the next card draw to come from a specific card. */
	readonly forcedCard?: { readonly deck: CardDeck; readonly cardId: number };
}

/** Trim/cap a setup-supplied callsign; fall back to the default when empty. */
function sanitizeName(raw: string | undefined, fallback: string): string {
	const trimmed = (raw ?? "").trim().slice(0, 16);
	return trimmed || fallback;
}

function assertPhase(state: GameState, expected: GamePhase, action: string): void {
	if (state.phase !== expected) {
		throw new Error(`Cannot ${action} during phase "${state.phase}" (expected "${expected}").`);
	}
}

function withPlayer(state: GameState, index: number, player: Player): GameState {
	const players = state.players.slice();
	players[index] = player;
	return { ...state, players };
}

/** Per-space ownership patch (a value for the one space being written). */
interface OwnershipPatch {
	readonly owner?: number | null;
	readonly buildings?: number;
	readonly mortgaged?: boolean;
}

/** Immutably patch one space's ownership record. */
function withOwnership(state: GameState, space: number, patch: OwnershipPatch): GameState {
	const owner = state.ownership.owner.slice();
	const buildings = state.ownership.buildings.slice();
	const mortgaged = state.ownership.mortgaged.slice();
	if (patch.owner !== undefined) owner[space] = patch.owner;
	if (patch.buildings !== undefined) buildings[space] = patch.buildings;
	if (patch.mortgaged !== undefined) mortgaged[space] = patch.mortgaged;
	return { ...state, ownership: { owner, buildings, mortgaged } };
}

/** Move credits between two players (rent, debt settlement, bankruptcy hand-over). */
function transferCredits(
	state: GameState,
	fromId: number,
	toId: number,
	amount: number,
): GameState {
	const fromIndex = state.players.findIndex((player) => player.id === fromId);
	const toIndex = state.players.findIndex((player) => player.id === toId);
	let next = withPlayer(state, fromIndex, {
		...state.players[fromIndex]!,
		credits: state.players[fromIndex]!.credits - amount,
	});
	next = withPlayer(next, toIndex, {
		...next.players[toIndex]!,
		credits: next.players[toIndex]!.credits + amount,
	});
	return next;
}

/**
 * When a single ship remains, the match is decided: Victory phase, winner
 * recorded, and a closing log line. Idempotent — safe to call repeatedly.
 */
function checkVictory(state: GameState): GameState {
	if (state.phase === "victory") return state;
	const active = state.players.filter((player) => !player.bankrupt);
	if (active.length > 1) return state;
	const winner = active[0] ?? null;
	const next: GameState = {
		...state,
		winner: winner?.id ?? null,
		victoryBy: "elimination",
		phase: "victory",
		pending: null,
	};
	return appendLog(
		next,
		"victory",
		winner
			? `${winner.name} is the last ship flying — VICTORY!`
			: "Every ship is lost — the void claims the match.",
	);
}

function appendLog(state: GameState, kind: LogKind, message: string): GameState {
	const entry: LogEntry = { id: state.logSeq, turn: state.turn, kind, message };
	return {
		...state,
		logSeq: state.logSeq + 1,
		log: [...state.log, entry].slice(-LOG_LIMIT),
	};
}

/** The player whose turn it is. */
export function activePlayer(state: GameState): Player {
	return state.players[state.currentPlayerIndex]!;
}

/** Initialize a 2–4 player hotseat match: everyone docks at Earth (space 0). */
export function createGame(playerCount: number, options: CreateGameOptions = {}): GameState {
	if (playerCount !== 2 && playerCount !== 3 && playerCount !== 4) {
		throw new Error(`playerCount must be 2, 3 or 4 — got ${playerCount}.`);
	}
	if (options.players && options.players.length !== playerCount) {
		throw new Error(
			`createGame expected ${playerCount} ship setups — got ${options.players.length}.`,
		);
	}
	const seed = options.seed ?? randomSeed();
	const { decks, rngState: deckRng } = createDecks(seed >>> 0 || 1);
	const modifiers: SpeedModifiers = {
		quickStart: options.modifiers?.quickStart === true,
		turnLimit: options.modifiers?.turnLimit === true,
		hostileTakeover: options.modifiers?.hostileTakeover === true,
	};
	const players: Player[] = Array.from({ length: playerCount }, (_, id) => {
		const setup = options.players?.[id];
		return {
			id,
			name: sanitizeName(setup?.name, DEFAULT_NAMES[id]!),
			shipColor: setup?.shipColor ?? SHIP_COLORS[id]!,
			shipIcon: setup?.shipIcon ?? DEFAULT_SHIP_ICONS[id]!,
			position: EARTH_INDEX,
			credits: START_CREDITS,
			inBlackHole: false,
			blackHoleTurns: 0,
			bankrupt: false,
			keptCards: [],
		};
	});
	const base: GameState = {
		players,
		currentPlayerIndex: 0,
		phase: "roll",
		turn: 1,
		lastRoll: null,
		lastMove: null,
		ownership: {
			owner: Array<number | null>(BOARD_SIZE).fill(null),
			buildings: Array<number>(BOARD_SIZE).fill(0),
			mortgaged: Array<boolean>(BOARD_SIZE).fill(false),
		},
		modifiers,
		decks,
		pending: null,
		winner: null,
		victoryBy: null,
		log: [],
		rngState: deckRng,
		logSeq: 0,
	};
	let next = appendLog(
		base,
		"system",
		`Mission start — ${playerCount} ships powered up on Earth. ${players[0]!.name} moves first.`,
	);
	if (modifiers.quickStart) next = dealQuickStart(next);
	return next;
}

/**
 * Quick Start modifier: deal QUICK_START_DEALS random unowned planets to
 * each player at launch. The deal draws from the same serializable PRNG as
 * the dice, so seeded games stay reproducible.
 */
function dealQuickStart(state: GameState): GameState {
	const pool = BOARD.filter((space) => space.kind === "property").map((space) => space.index);
	const { ids, rngState } = shuffleIds(pool, state.rngState);
	let next: GameState = { ...state, rngState };
	let cursor = 0;
	for (const player of next.players) {
		const dealt = ids.slice(cursor, cursor + QUICK_START_DEALS);
		cursor += QUICK_START_DEALS;
		const owner = next.ownership.owner.slice();
		for (const space of dealt) owner[space] = player.id;
		next = { ...next, ownership: { ...next.ownership, owner } };
		const names = dealt.map((space) => spaceAt(space).name).join(" & ");
		next = appendLog(next, "system", `Quick Start — ${player.name} claims ${names}.`);
	}
	return next;
}

/**
 * Roll 2d6 and move the active ship: clockwise advance, Earth grant on pass
 * or landing, wormhole warps (7↔21), Black Hole capture on 14.
 *
 * While trapped in the Black Hole: rolling doubles breaks free (and moves);
 * otherwise the ship strains — until the third trapped turn, when a fuel
 * purge is auto-burned. Fuel can also be paid manually via
 * {@link payBlackHoleFuel} before rolling.
 */
export function rollDiceAndMove(state: GameState, options: RollOptions = {}): GameState {
	assertPhase(state, "roll", "roll the dice");
	const player = activePlayer(state);

	let rngState = state.rngState;
	let a: number;
	let b: number;
	if (options.dice) {
		[a, b] = options.dice;
		for (const die of [a, b]) {
			if (!Number.isInteger(die) || die < 1 || die > 6) {
				throw new Error(`Invalid dice value ${die} — dice must be integers 1–6.`);
			}
		}
	} else {
		const first = rollDie(rngState);
		a = first.die;
		rngState = first.rngState;
		const second = rollDie(rngState);
		b = second.die;
		rngState = second.rngState;
	}

	const dice: DiceResult = { a, b, total: a + b, doubles: a === b };
	let next: GameState = { ...state, rngState, lastRoll: dice };
	next = appendLog(
		next,
		"roll",
		`${player.name} rolls ${a} + ${b} = ${dice.total}${dice.doubles ? " — doubles!" : "."}`,
	);

	if (player.inBlackHole) {
		if (dice.doubles) {
			next = appendLog(
				next,
				"blackhole",
				`Doubles shear the event horizon — ${player.name} breaks free!`,
			);
			return moveShip(next, dice, "doubles", options.forcedCard);
		}
		if (player.blackHoleTurns >= 2 && player.credits >= BLACK_HOLE_FUEL_COST) {
			next = appendLog(
				next,
				"fuel",
				`Third turn trapped — the auto fuel-purge burns ${BLACK_HOLE_FUEL_COST} CR.`,
			);
			return moveShip(next, dice, "auto-fuel", options.forcedCard);
		}
		// Still captured: burn the turn straining against the horizon.
		next = withPlayer(next, state.currentPlayerIndex, {
			...player,
			blackHoleTurns: player.blackHoleTurns + 1,
		});
		next = appendLog(
			next,
			"blackhole",
			`No doubles — ${player.name} strains against the event horizon (${player.blackHoleTurns + 1}/3).`,
		);
		return { ...next, phase: "end-turn", lastMove: null };
	}

	return moveShip(next, dice, null, options.forcedCard);
}

/** Core movement: advance, pay Earth, resolve wormhole warp, check capture. */
function moveShip(
	state: GameState,
	dice: DiceResult,
	escaped: BlackHoleEscape | null,
	forcedCard?: RollOptions["forcedCard"],
): GameState {
	const player = activePlayer(state);
	const from = player.position;

	const path: number[] = [];
	for (let step = 1; step <= dice.total; step += 1) {
		path.push(wrap(from + step));
	}

	let next = state;
	let landed = wrap(from + dice.total);
	let warp: MoveSummary["warp"] = null;
	let grant = 0;
	let fuelBurned = 0;

	// Earth (space 0): passing *or* landing pays the Mission Grant.
	const crossesEarth = path.includes(EARTH_INDEX);
	if (crossesEarth) {
		grant += EARTH_GRANT;
		next = appendLog(
			next,
			"payout",
			landed === EARTH_INDEX
				? `${player.name} docks at Earth — Mission Grant +${EARTH_GRANT} CR.`
				: `${player.name} passes Earth — Mission Grant +${EARTH_GRANT} CR.`,
		);
	}

	// Wormholes: Alpha (7) flings to Beta (21); Beta (21) hurls to Alpha (7),
	// crossing Earth on the way. No warp chains — the exit space is final.
	if (landed === WORMHOLE_ALPHA_INDEX) {
		warp = { from: landed, to: WORMHOLE_BETA_INDEX };
		landed = WORMHOLE_BETA_INDEX;
		next = appendLog(
			next,
			"warp",
			`Wormhole Alpha seizes ${player.name} — flung ${WARP_DISTANCE} spaces to Wormhole Beta!`,
		);
	} else if (landed === WORMHOLE_BETA_INDEX) {
		warp = { from: landed, to: WORMHOLE_ALPHA_INDEX };
		landed = WORMHOLE_ALPHA_INDEX;
		grant += EARTH_GRANT;
		next = appendLog(
			next,
			"warp",
			`Wormhole Beta hurls ${player.name} past Earth (+${EARTH_GRANT} CR) to Wormhole Alpha!`,
		);
	}

	// Black Hole capture — only when this roll didn't free the ship.
	let trapped = false;
	if (landed === BLACK_HOLE_INDEX && escaped === null) {
		trapped = true;
		next = appendLog(
			next,
			"blackhole",
			`${player.name} is caught in the Black Hole's event horizon!`,
		);
	}

	if (escaped === "auto-fuel") {
		fuelBurned = BLACK_HOLE_FUEL_COST;
	}

	next = withPlayer(next, state.currentPlayerIndex, {
		...player,
		position: landed,
		credits: player.credits + grant - fuelBurned,
		inBlackHole: trapped || (escaped !== null ? false : player.inBlackHole),
		blackHoleTurns: trapped || escaped !== null ? 0 : player.blackHoleTurns,
	});

	// Economy: the settled space may demand a purchase, an upgrade, a card,
	// a hostile takeover, or rent.
	const resolved = resolveLanding(next, landed, forcedCard);
	next = resolved.next;

	const summary: MoveSummary = {
		seq: next.logSeq,
		playerIndex: state.currentPlayerIndex,
		dice,
		from,
		to: landed,
		path,
		warp,
		passedEarth: crossesEarth,
		trapped,
		escaped,
		creditsDelta: activePlayer(next).credits - player.credits,
		landing: resolved.landing,
	};

	return { ...next, phase: "end-turn", lastMove: summary };
}

/**
 * Resolve the settled landing space: card spaces draw immediately, unowned
 * territory opens a Buy prompt, own territory with build headroom opens the
 * Upgrade prompt, and rival territory offers a Hostile Takeover (modifier)
 * or collects rent — forcing liquidation when the debt can't be covered.
 *
 * Every branch sets `pending` explicitly (including `null`), so the function
 * is safe to call both from a fresh roll and from a card-driven move where
 * a card prompt may already be latched.
 */
function resolveLanding(
	state: GameState,
	landed: number,
	forcedCard?: RollOptions["forcedCard"],
): { next: GameState; landing: LandingOutcome } {
	const space = spaceAt(landed);
	const player = activePlayer(state);

	// Card space: draw now (deterministic piles); the effect applies when the
	// player acknowledges the draw dialog. The E2E seam may force a card from
	// any deck onto any card space; production draws from the space's own deck.
	if (space.kind === "card") {
		const deck = forcedCard?.deck ?? space.deck;
		const drawn = forcedCard
			? drawForced(state.decks, deck, forcedCard.cardId)
			: drawCard(state.decks, deck, state.rngState);
		let next: GameState = { ...state, decks: drawn.decks };
		if (drawn.rngState !== undefined) next = { ...next, rngState: drawn.rngState };
		next = appendLog(next, "card", `${player.name} draws ${drawn.card.name}.`);
		return {
			next: { ...next, pending: { kind: "card", deck, card: drawn.card } },
			landing: { kind: "card", space: landed },
		};
	}

	if (space.kind !== "property" && space.kind !== "galaxy") {
		return { next: { ...state, pending: null }, landing: { kind: "none", space: landed } };
	}

	const ownerId = ownerOf(state, landed);

	// Unowned: Buy or Pass.
	if (ownerId === null) {
		return {
			next: { ...state, pending: { kind: "buy", space: landed, price: space.price } },
			landing: { kind: "buy", space: landed },
		};
	}

	// Own territory: Upgrade prompt whenever something can still be built.
	if (ownerId === player.id) {
		if (!canBuildOn(state, player.id, landed)) {
			return { next: { ...state, pending: null }, landing: { kind: "none", space: landed } };
		}
		return {
			next: { ...state, pending: { kind: "upgrade", space: landed } },
			landing: { kind: "upgrade", space: landed },
		};
	}

	// Rival territory. With Hostile Takeover armed, an unbuilt, unmortgaged
	// rival planet can be seized for 2× list — otherwise rent flows now.
	const owner = state.players[ownerId]!;
	if (
		state.modifiers.hostileTakeover &&
		space.kind === "property" &&
		buildingLevel(state, landed) === 0 &&
		!isMortgaged(state, landed)
	) {
		const price = takeoverPrice(space.price);
		const next = appendLog(
			state,
			"takeover",
			`Hostile Takeover — ${player.name} may seize ${space.name} from ${owner.name} for ${price} CR.`,
		);
		return {
			next: { ...next, pending: { kind: "takeover", space: landed, price } },
			landing: { kind: "takeover", space: landed },
		};
	}

	return collectRent(state, landed);
}

/**
 * Rival territory without a takeover offer: rent flows now, or the landing
 * player enters liquidation. Shared by plain landings and declined
 * Hostile Takeovers so the toll can never drift between paths.
 */
function collectRent(
	state: GameState,
	landed: number,
): { next: GameState; landing: LandingOutcome } {
	const space = spaceAt(landed);
	const player = activePlayer(state);
	const ownerId = ownerOf(state, landed);
	if (ownerId === null) {
		return { next: { ...state, pending: null }, landing: { kind: "none", space: landed } };
	}

	const quote = computeRent(state, landed);
	const owner = state.players[ownerId]!;

	if (quote.mortgaged) {
		const next = appendLog(
			state,
			"rent",
			`${owner.name}'s ${space.name} is mortgaged — ${player.name} finds no toll due.`,
		);
		return { next: { ...next, pending: null }, landing: { kind: "none", space: landed } };
	}

	if (player.credits >= quote.amount) {
		let next = transferCredits(state, player.id, ownerId, quote.amount);
		const bonus = quote.pairBonus ? " — System Bonus 2×!" : ".";
		next = appendLog(
			next,
			"rent",
			`${player.name} landed on ${space.name} — paid ${quote.amount} CR to ${owner.name}${bonus}`,
		);
		return {
			next: { ...next, pending: null },
			landing: { kind: "rent", space: landed, amount: quote.amount, creditor: ownerId },
		};
	}

	const next = appendLog(
		state,
		"debt",
		`${player.name} can't cover ${quote.amount} CR rent on ${space.name} — liquidation required!`,
	);
	return {
		next: {
			...next,
			pending: { kind: "liquidate", debt: quote.amount, creditor: ownerId, reason: "rent" },
		},
		landing: { kind: "none", space: landed },
	};
}

/* ------------------------------------------------------------------ */
/* Card resolution (Milestone 3)                                       */
/* ------------------------------------------------------------------ */

/** Close a card prompt: log the outcome and clear the pending decision. */
function finishCard(state: GameState, message: string): GameState {
	return { ...appendLog(state, "card", message), pending: null };
}

/** Credit one player from the Bank. */
function creditPlayer(state: GameState, playerId: number, amount: number): GameState {
	const index = state.players.findIndex((player) => player.id === playerId);
	const player = state.players[index]!;
	return withPlayer(state, index, { ...player, credits: player.credits + amount });
}

/**
 * A card fee: pay it when credits allow, otherwise open the liquidation
 * prompt (debt owed to the Bank — `creditor: null`).
 */
function payCardFee(state: GameState, player: Player, amount: number, card: CardDef): GameState {
	if (player.credits >= amount) {
		const next = withPlayer(state, state.currentPlayerIndex, {
			...player,
			credits: player.credits - amount,
		});
		return finishCard(next, `${player.name} pays ${amount} CR — ${card.name}.`);
	}
	const logged = appendLog(
		state,
		"debt",
		`${player.name} can't cover ${amount} CR (${card.name}) — liquidation required!`,
	);
	return {
		...logged,
		pending: { kind: "liquidate", debt: amount, creditor: null, reason: "card" },
	};
}

/**
 * Resolve the drawn card: file it to the discard (keepable cards leave the
 * deck entirely) and apply its effect. Movement effects settle through the
 * same landing rules as dice movement; unaffordable fees open liquidation.
 */
export function resolveCard(state: GameState): GameState {
	assertPhase(state, "end-turn", "resolve a card");
	const pending = state.pending;
	if (pending?.kind !== "card") throw new Error("No card is pending.");
	const { card, deck } = pending;
	const effect = card.effect;
	const player = activePlayer(state);

	// Keepable cards leave the deck; everything else files to the discard.
	const next: GameState =
		effect.kind === "keep" ? state : { ...state, decks: discardCard(state.decks, deck, card.id) };

	switch (effect.kind) {
		case "collect":
			return finishCard(
				creditPlayer(next, player.id, effect.amount),
				`${player.name} collects ${effect.amount} CR — ${card.name}.`,
			);

		case "pay":
			return payCardFee(next, player, effect.amount, card);

		case "pay-per-outpost": {
			const count = outpostsOwned(state, player.id);
			if (count === 0) {
				return finishCard(next, `${card.name} sweeps past ${player.name} — no Outposts to burn.`);
			}
			return payCardFee(next, player, effect.amount * count, card);
		}

		case "pay-each-rival": {
			const rivals = next.players.filter(
				(candidate) => !candidate.bankrupt && candidate.id !== player.id,
			);
			if (rivals.length === 0) {
				return finishCard(next, `${card.name} finds no rivals left to tax.`);
			}
			const total = effect.amount * rivals.length;
			if (player.credits < total) {
				const logged = appendLog(
					next,
					"debt",
					`${player.name} can't cover ${total} CR (${card.name}) — liquidation required!`,
				);
				return {
					...logged,
					pending: { kind: "liquidate", debt: total, creditor: null, reason: "card" },
				};
			}
			let paid = next;
			for (const rival of rivals) {
				paid = transferCredits(paid, player.id, rival.id, effect.amount);
			}
			return finishCard(
				paid,
				`${card.name} taxes ${player.name} — ${effect.amount} CR to every rival.`,
			);
		}

		case "collect-per-galaxy": {
			const count = galaxiesOwned(state, player.id);
			if (count === 0) {
				return finishCard(next, `${card.name} finds no Warp Gates to harvest.`);
			}
			const total = effect.amount * count;
			return finishCard(
				creditPlayer(next, player.id, total),
				`${player.name} collects ${total} CR — ${count} Warp Gate${count > 1 ? "s" : ""} harvested.`,
			);
		}

		case "collect-per-outpost": {
			const count = outpostsOwned(state, player.id);
			if (count === 0) {
				return finishCard(next, `${card.name} finds no Outposts to feed.`);
			}
			const total = effect.amount * count;
			return finishCard(
				creditPlayer(next, player.id, total),
				`${player.name} collects ${total} CR — ${count} Outpost${count > 1 ? "s" : ""} harvesting.`,
			);
		}

		case "keep": {
			const kept = withPlayer(next, state.currentPlayerIndex, {
				...player,
				keptCards: [...player.keptCards, card.key],
			});
			return finishCard(kept, `${player.name} files ${card.name} away — kept for a dire moment.`);
		}

		case "advance-to":
			return cardMove(next, player, effect.space, "forward", card);

		case "advance":
			return cardMove(next, player, wrap(player.position + effect.spaces), "forward", card);

		case "retreat":
			return cardMove(next, player, wrap(player.position - effect.spaces), "back", card);

		case "black-hole":
			return cardMove(next, player, BLACK_HOLE_INDEX, "forward", card);
	}
}

/**
 * Move the ship as the result of a card effect: step (forward or back) to
 * the target, pay the Earth grant only when passing forward, capture on the
 * Black Hole, and resolve the settled space like any landing. Card jumps
 * never chain wormholes — the destination is final.
 */
function cardMove(
	state: GameState,
	player: Player,
	target: number,
	direction: "forward" | "back",
	card: CardDef,
): GameState {
	const from = player.position;
	if (from === target) {
		return finishCard(
			state,
			`${card.name} — ${player.name} already holds ${spaceAt(target).name}.`,
		);
	}

	const path: number[] = [];
	let step = from;
	for (;;) {
		step = direction === "forward" ? wrap(step + 1) : wrap(step - 1);
		path.push(step);
		if (step === target) break;
	}

	// "Pulled directly into the Black Hole" skips the Mission Grant even when
	// its flight path crosses Earth; every other forward move pays the grant.
	const directPull = card.effect.kind === "black-hole";
	const crossesEarth = direction === "forward" && !directPull && path.includes(EARTH_INDEX);
	const trapped = target === BLACK_HOLE_INDEX;
	let next = state;

	if (crossesEarth) {
		next = appendLog(
			next,
			"payout",
			`${player.name} passes Earth — Mission Grant +${EARTH_GRANT} CR.`,
		);
	}

	// Settle the ship on its destination: position, grant, and any capture.
	const mover = activePlayer(next);
	next = withPlayer(next, state.currentPlayerIndex, {
		...mover,
		position: target,
		credits: mover.credits + (crossesEarth ? EARTH_GRANT : 0),
		inBlackHole: trapped,
		blackHoleTurns: trapped ? 0 : mover.blackHoleTurns,
	});

	if (trapped) {
		next = appendLog(
			next,
			"blackhole",
			`${card.name} drags ${player.name} into the event horizon!`,
		);
		const summary: MoveSummary = {
			seq: next.logSeq,
			playerIndex: state.currentPlayerIndex,
			from,
			to: target,
			path,
			warp: null,
			passedEarth: crossesEarth,
			trapped,
			escaped: null,
			creditsDelta: activePlayer(next).credits - player.credits,
			landing: { kind: "none", space: target },
		};
		return { ...next, phase: "end-turn", lastMove: summary, pending: null };
	}

	// The settled space resolves like any landing (buy/upgrade/rent/takeover).
	const resolved = resolveLanding(next, target);
	const summary: MoveSummary = {
		seq: resolved.next.logSeq,
		playerIndex: state.currentPlayerIndex,
		from,
		to: target,
		path,
		warp: null,
		passedEarth: crossesEarth,
		trapped,
		escaped: null,
		creditsDelta: activePlayer(resolved.next).credits - player.credits,
		landing: resolved.landing,
	};
	return { ...resolved.next, phase: "end-turn", lastMove: summary };
}

/**
 * Resolve the Hostile Takeover prompt: seize the rival planet for 2× list
 * (credits flow to the owner, ownership flips) — or decline and pay rent.
 */
export function resolveTakeover(state: GameState, choice: "seize" | "decline"): GameState {
	assertPhase(state, "end-turn", "resolve a takeover");
	const pending = state.pending;
	if (pending?.kind !== "takeover") throw new Error("No hostile takeover is pending.");
	const player = activePlayer(state);
	const spaceDef = spaceAt(pending.space);
	const ownerId = ownerOf(state, pending.space);
	if (ownerId === null || ownerId === player.id) {
		throw new Error("The takeover target is no longer a rival holding.");
	}
	const owner = state.players[ownerId]!;

	if (choice === "decline") {
		const declined = appendLog(
			state,
			"takeover",
			`${player.name} declines to seize ${spaceDef.name} — the rent toll stands.`,
		);
		return collectRent(declined, pending.space).next;
	}

	if (player.credits < pending.price) {
		throw new Error(
			`Insufficient credits to seize ${spaceDef.name} (${player.credits} < ${pending.price}).`,
		);
	}
	let next = transferCredits(state, player.id, ownerId, pending.price);
	next = withOwnership(next, pending.space, { owner: player.id });
	next = appendLog(
		next,
		"takeover",
		`${player.name} seizes ${spaceDef.name} from ${owner.name} for ${pending.price} CR (2× list)!`,
	);
	return { ...next, pending: null };
}

/**
 * Play a kept Escape Thrusters card while trapped: a free escape from the
 * Black Hole. The card is consumed back into its deck's discard pile; the
 * freed ship may still roll and move this turn.
 */
export function playEscapeThrusters(state: GameState): GameState {
	assertPhase(state, "roll", "play Escape Thrusters");
	const player = activePlayer(state);
	if (!player.inBlackHole) {
		throw new Error(`${player.name} is not trapped in the Black Hole.`);
	}
	if (!player.keptCards.includes(ESCAPE_THRUSTERS_KEY)) {
		throw new Error(`${player.name} has no Escape Thrusters to play.`);
	}
	let next = withPlayer(state, state.currentPlayerIndex, {
		...player,
		inBlackHole: false,
		blackHoleTurns: 0,
		keptCards: player.keptCards.filter((key) => key !== ESCAPE_THRUSTERS_KEY),
	});
	next = { ...next, decks: discardCard(next.decks, "subspace-transmission", escapeThrusterId()) };
	return appendLog(
		next,
		"card",
		`${player.name} fires the Escape Thrusters — free of the event horizon!`,
	);
}

/**
 * Manually burn fuel to escape the Black Hole. Valid during the `roll`
 * phase while trapped; the freed ship may still roll and move this turn.
 */
export function payBlackHoleFuel(state: GameState): GameState {
	assertPhase(state, "roll", "pay fuel");
	const player = activePlayer(state);
	if (!player.inBlackHole) {
		throw new Error(`${player.name} is not trapped in the Black Hole.`);
	}
	if (player.credits < BLACK_HOLE_FUEL_COST) {
		throw new Error(
			`Insufficient credits for fuel burn (${player.credits} < ${BLACK_HOLE_FUEL_COST}).`,
		);
	}
	const next = withPlayer(state, state.currentPlayerIndex, {
		...player,
		inBlackHole: false,
		blackHoleTurns: 0,
		credits: player.credits - BLACK_HOLE_FUEL_COST,
	});
	return appendLog(
		next,
		"fuel",
		`${player.name} burns ${BLACK_HOLE_FUEL_COST} CR of fusion fuel — engines free!`,
	);
}

/**
 * Resolve the Buy/Pass prompt. Buying deducts the price and claims the
 * space; passing simply closes the prompt. The turn stays in `end-turn`.
 */
export function resolveBuy(state: GameState, choice: "buy" | "pass"): GameState {
	assertPhase(state, "end-turn", "resolve a purchase");
	const pending = state.pending;
	if (pending?.kind !== "buy") throw new Error("No purchase is pending.");
	const player = activePlayer(state);
	const space = spaceAt(pending.space);

	if (choice === "pass") {
		const next = appendLog(state, "buy", `${player.name} passes on ${space.name}.`);
		return { ...next, pending: null };
	}

	if (player.credits < pending.price) {
		throw new Error(
			`Insufficient credits to claim ${space.name} (${player.credits} < ${pending.price}).`,
		);
	}
	let next = withPlayer(state, state.currentPlayerIndex, {
		...player,
		credits: player.credits - pending.price,
	});
	next = withOwnership(next, pending.space, { owner: player.id });
	next = appendLog(next, "buy", `${player.name} claims ${space.name} for ${pending.price} CR.`);
	return { ...next, pending: null };
}

/** Close the Upgrade prompt — the ship stands down without building. */
export function resolveUpgrade(state: GameState): GameState {
	assertPhase(state, "end-turn", "close the upgrade bay");
	if (state.pending?.kind !== "upgrade") throw new Error("No upgrade is pending.");
	return { ...state, pending: null };
}

function assertUpgradePending(state: GameState, action: string): number {
	assertPhase(state, "end-turn", action);
	const pending = state.pending;
	if (pending?.kind !== "upgrade") {
		throw new Error(`Cannot ${action}: no upgrade is pending.`);
	}
	return pending.space;
}

/**
 * Raise one Outpost on the space under the open Upgrade prompt. The prompt
 * stays open — build up to 3 Outposts (or a Starbase) or stand down.
 */
export function buildOutpost(state: GameState): GameState {
	const space = assertUpgradePending(state, "build an Outpost");
	const player = activePlayer(state);
	if (!canBuildOn(state, player.id, space)) {
		throw new Error(`${player.name} cannot build Outposts on ${spaceAt(space).name} right now.`);
	}
	if (player.credits < OUTPOST_COST) {
		throw new Error(`Insufficient credits for an Outpost (${player.credits} < ${OUTPOST_COST}).`);
	}
	const level = buildingLevel(state, space);
	let next = withPlayer(state, state.currentPlayerIndex, {
		...player,
		credits: player.credits - OUTPOST_COST,
	});
	next = withOwnership(next, space, { buildings: level + 1 });
	next = appendLog(
		next,
		"build",
		`${player.name} raises Outpost ${level + 1} on ${spaceAt(space).name} (−${OUTPOST_COST} CR).`,
	);
	return next;
}

/**
 * Raise the Starbase (tier 4) over 3 standing Outposts — only with the full
 * color pair owned. Mortgages and rival ownership block construction.
 */
export function buildStarbase(state: GameState): GameState {
	const space = assertUpgradePending(state, "build a Starbase");
	const player = activePlayer(state);
	const spaceDef = spaceAt(space);
	if (spaceDef.kind !== "property") throw new Error("Starbases only stand on planets/moons.");
	if (buildingLevel(state, space) < MAX_OUTPOSTS) {
		throw new Error(`A Starbase requires ${MAX_OUTPOSTS} Outposts first.`);
	}
	if (!ownsFullPair(state, player.id, spaceDef.group)) {
		throw new Error(`The Starbase needs the full ${PROPERTY_GROUPS[spaceDef.group].label} pair.`);
	}
	if (!canBuildOn(state, player.id, space)) {
		throw new Error(`${player.name} cannot build on ${spaceDef.name} right now.`);
	}
	if (player.credits < STARBASE_COST) {
		throw new Error(`Insufficient credits for a Starbase (${player.credits} < ${STARBASE_COST}).`);
	}
	let next = withPlayer(state, state.currentPlayerIndex, {
		...player,
		credits: player.credits - STARBASE_COST,
	});
	next = withOwnership(next, space, { buildings: 4 });
	next = appendLog(
		next,
		"build",
		`${player.name} constructs a Starbase over ${spaceDef.name} (−${STARBASE_COST} CR)!`,
	);
	return next;
}

function assertLiquidating(
	state: GameState,
	action: string,
): PendingAction & { kind: "liquidate" } {
	assertPhase(state, "end-turn", action);
	const pending = state.pending;
	if (pending?.kind !== "liquidate") {
		throw new Error(`Cannot ${action}: no debt is pending.`);
	}
	return pending;
}

/**
 * Settle a pending debt once the debtor can cover it: credits move to the
 * creditor (or the Bank keeps them) and the Liquidation prompt closes.
 * Runs automatically after any liquidation action that raises credits.
 */
export function settleDebt(state: GameState): GameState {
	const pending = assertLiquidating(state, "settle debt");
	const player = activePlayer(state);
	if (player.credits < pending.debt) {
		throw new Error(
			`${player.name} cannot cover ${pending.debt} CR yet (${player.credits} CR available).`,
		);
	}
	let next: GameState;
	if (pending.creditor === null) {
		next = withPlayer(state, state.currentPlayerIndex, {
			...player,
			credits: player.credits - pending.debt,
		});
	} else {
		next = transferCredits(state, player.id, pending.creditor, pending.debt);
	}
	const creditorName =
		pending.creditor === null ? "the Bank" : state.players[pending.creditor]!.name;
	next = appendLog(next, "debt", `${player.name} settles ${pending.debt} CR with ${creditorName}.`);
	return { ...next, pending: null };
}

/** Auto-settle helper: pay the debt the moment credits allow it. */
function tryAutoSettle(state: GameState): GameState {
	const pending = state.pending;
	if (pending?.kind !== "liquidate") return state;
	if (activePlayer(state).credits < pending.debt) return state;
	return settleDebt(state);
}

/**
 * Liquidation: sell one building back at 50% — the top Outpost, or the whole
 * Starbase (which falls back to 3 Outposts). Raises credits, then auto-settles.
 */
export function sellBuilding(
	state: GameState,
	space: number,
	kind: "outpost" | "starbase",
): GameState {
	assertLiquidating(state, "sell a building");
	const player = activePlayer(state);
	const spaceDef = spaceAt(space);
	if (ownerOf(state, space) !== player.id) {
		throw new Error(`${player.name} does not own ${spaceDef.name}.`);
	}
	if (isMortgaged(state, space)) {
		throw new Error(`${spaceDef.name} is mortgaged — lift the mortgage before selling.`);
	}
	const level = buildingLevel(state, space);
	if (kind === "starbase") {
		if (level !== 4) throw new Error(`${spaceDef.name} has no Starbase to sell.`);
	} else if (level < 1 || level > MAX_OUTPOSTS) {
		throw new Error(`${spaceDef.name} has no Outposts to sell.`);
	}
	const refund = sellRefund(kind);
	let next = withPlayer(state, state.currentPlayerIndex, {
		...player,
		credits: player.credits + refund,
	});
	next = withOwnership(next, space, { buildings: kind === "starbase" ? MAX_OUTPOSTS : level - 1 });
	next = appendLog(
		next,
		"debt",
		`${player.name} sells ${kind === "starbase" ? "the Starbase" : "an Outpost"} on ${spaceDef.name} for ${refund} CR.`,
	);
	return tryAutoSettle(next);
}

/**
 * Liquidation: mortgage an owned, unbuilt space for 50% of its price.
 * Mortgaged spaces collect no rent; buildings must be sold first.
 */
export function mortgageProperty(state: GameState, space: number): GameState {
	assertLiquidating(state, "mortgage a property");
	const player = activePlayer(state);
	const spaceDef = spaceAt(space);
	if (spaceDef.kind !== "property" && spaceDef.kind !== "galaxy") {
		throw new Error(`${spaceDef.name} cannot be mortgaged.`);
	}
	if (ownerOf(state, space) !== player.id) {
		throw new Error(`${player.name} does not own ${spaceDef.name}.`);
	}
	if (isMortgaged(state, space)) {
		throw new Error(`${spaceDef.name} is already mortgaged.`);
	}
	if (buildingLevel(state, space) > 0) {
		throw new Error(`Sell the buildings on ${spaceDef.name} before mortgaging it.`);
	}
	const raised = mortgageValue(spaceDef.price);
	let next = withPlayer(state, state.currentPlayerIndex, {
		...player,
		credits: player.credits + raised,
	});
	next = withOwnership(next, space, { mortgaged: true });
	next = appendLog(next, "debt", `${player.name} mortgages ${spaceDef.name} for ${raised} CR.`);
	return tryAutoSettle(next);
}

/**
 * Liquidation: lift a mortgage for its principal plus 10% interest. Spends
 * credits, so it never settles a debt — it recovers a stranded asset.
 */
export function unmortgageProperty(state: GameState, space: number): GameState {
	assertLiquidating(state, "lift a mortgage");
	const player = activePlayer(state);
	const spaceDef = spaceAt(space);
	if (spaceDef.kind !== "property" && spaceDef.kind !== "galaxy") {
		throw new Error(`${spaceDef.name} cannot be mortgaged.`);
	}
	if (ownerOf(state, space) !== player.id) {
		throw new Error(`${player.name} does not own ${spaceDef.name}.`);
	}
	if (!isMortgaged(state, space)) {
		throw new Error(`${spaceDef.name} is not mortgaged.`);
	}
	const cost = unmortgageCost(spaceDef.price);
	if (player.credits < cost) {
		throw new Error(`Insufficient credits to lift the mortgage (${player.credits} < ${cost}).`);
	}
	let next = withPlayer(state, state.currentPlayerIndex, {
		...player,
		credits: player.credits - cost,
	});
	next = withOwnership(next, space, { mortgaged: false });
	next = appendLog(
		next,
		"debt",
		`${player.name} lifts the mortgage on ${spaceDef.name} for ${cost} CR.`,
	);
	return next;
}

/**
 * Declare bankruptcy: remaining credits go to the creditor (or the Bank),
 * holdings transfer with buildings demolished — mortgages ride along — and
 * the player is eliminated from turn order. One ship left means Victory.
 */
export function declareBankruptcy(state: GameState): GameState {
	const pending = assertLiquidating(state, "declare bankruptcy");
	const player = activePlayer(state);

	let next = state;
	if (pending.creditor !== null && player.credits > 0) {
		next = transferCredits(next, player.id, pending.creditor, player.credits);
	}
	next = withPlayer(next, state.currentPlayerIndex, {
		...player,
		credits: 0,
		bankrupt: true,
	});

	// Holdings change hands: buildings are always demolished; mortgages survive
	// a transfer to a creditor, and the Bank reclaims everything outright.
	const owner = next.ownership.owner.slice();
	const buildings = next.ownership.buildings.slice();
	const mortgaged = next.ownership.mortgaged.slice();
	for (let index = 0; index < owner.length; index += 1) {
		if (owner[index] !== player.id) continue;
		buildings[index] = 0;
		if (pending.creditor === null) {
			owner[index] = null;
			mortgaged[index] = false;
		} else {
			owner[index] = pending.creditor;
		}
	}
	next = { ...next, ownership: { owner, buildings, mortgaged }, pending: null };

	const creditorName =
		pending.creditor === null ? "the Bank" : next.players[pending.creditor]!.name;
	next = appendLog(
		next,
		"debt",
		pending.creditor === null
			? `${player.name} declares bankruptcy — the Bank reclaims every holding.`
			: `${player.name} is bankrupt — ${creditorName} seizes the holdings and the last credits.`,
	);
	return checkVictory(next);
}

/**
 * Pass the controls to the next living ship; eliminated players are skipped
 * and the round counter ticks when play wraps past the start. With the Turn
 * Limit modifier, the final round's completion settles the match on net worth.
 */
export function endTurn(state: GameState): GameState {
	assertPhase(state, "end-turn", "end the turn");
	if (state.pending) {
		throw new Error("Cannot end the turn while a decision is pending.");
	}
	const count = state.players.length;
	let nextIndex = state.currentPlayerIndex;
	let hops = 0;
	do {
		nextIndex = (nextIndex + 1) % count;
		hops += 1;
	} while (state.players[nextIndex]!.bankrupt && hops < count);
	if (state.players[nextIndex]!.bankrupt) {
		throw new Error("No living ship remains to take the turn.");
	}
	const wraps = nextIndex < state.currentPlayerIndex || nextIndex === 0;

	// Turn Limit: once the final round completes, net worth decides the match.
	if (state.modifiers.turnLimit && wraps && state.turn >= TURN_LIMIT_ROUNDS) {
		return settleByTurnLimit(state);
	}

	return {
		...state,
		currentPlayerIndex: nextIndex,
		phase: "roll",
		turn: wraps ? state.turn + 1 : state.turn,
	};
}

/**
 * Turn Limit verdict: the highest net worth (credits + holdings) among
 * living ships takes the match. An exact tie leaves the crown unclaimed.
 */
function settleByTurnLimit(state: GameState): GameState {
	const living = state.players.filter((player) => !player.bankrupt);
	let leader: Player | null = null;
	let best = -1;
	let tie = false;
	for (const player of living) {
		const worth = netWorth(state, player.id);
		if (worth > best) {
			best = worth;
			leader = player;
			tie = false;
		} else if (worth === best) {
			tie = true;
		}
	}
	const next: GameState = {
		...state,
		winner: tie ? null : (leader?.id ?? null),
		victoryBy: "net-worth",
		phase: "victory",
		pending: null,
	};
	return appendLog(
		next,
		"victory",
		tie
			? `Round limit reached — a dead heat at ${best} CR net worth. The void declines to choose.`
			: `Round limit reached — ${leader!.name} leads the fleet with ${best} CR net worth. VICTORY!`,
	);
}

/**
 * Test/debug seam: place a ship on a space without moving. Used by Vitest
 * fixtures and the browser E2E seam — never by production UI flows.
 */
export function debugPlacePlayer(state: GameState, playerIndex: number, space: number): GameState {
	const player = state.players[playerIndex];
	if (!player) {
		throw new Error(`No player at index ${playerIndex}.`);
	}
	return withPlayer(state, playerIndex, { ...player, position: wrap(space) });
}

/**
 * Test/debug seam: set a player's credit balance without moving. Used by the
 * Vitest fixtures and the browser E2E seam — never by production UI flows.
 */
export function debugSetCredits(state: GameState, playerIndex: number, credits: number): GameState {
	const player = state.players[playerIndex];
	if (!player) throw new Error(`No player at index ${playerIndex}.`);
	if (!Number.isInteger(credits) || credits < 0) {
		throw new Error(`Invalid credit amount ${credits}.`);
	}
	return withPlayer(state, playerIndex, { ...player, credits });
}

/**
 * Test/debug seam: grant or release ownership of a space. Used by the E2E
 * seam to stage economy scenarios — never by production UI flows.
 */
export function debugSetOwner(state: GameState, space: number, playerId: number | null): GameState {
	const spaceDef = spaceAt(space);
	if (spaceDef.kind !== "property" && spaceDef.kind !== "galaxy") {
		throw new Error(`${spaceDef.name} cannot be owned.`);
	}
	if (playerId !== null && !state.players[playerId]) {
		throw new Error(`No player at index ${playerId}.`);
	}
	return withOwnership(state, wrap(space), { owner: playerId });
}

/**
 * Test/debug seam: set a space's building level (0–4). Used by the E2E seam
 * — never by production UI flows.
 */
export function debugSetBuildings(state: GameState, space: number, level: number): GameState {
	if (!Number.isInteger(level) || level < 0 || level > 4) {
		throw new Error(`Invalid building level ${level}.`);
	}
	return withOwnership(state, wrap(space), { buildings: level });
}

/**
 * Test/debug seam: flag a space as mortgaged. Used by the E2E seam and
 * fixtures — never by production UI flows.
 */
export function debugSetMortgaged(state: GameState, space: number, mortgaged: boolean): GameState {
	return withOwnership(state, wrap(space), { mortgaged });
}

/**
 * Test/debug seam: set the round counter. Used by the E2E seam to stage a
 * Turn-Limit finale — never by production UI flows.
 */
export function debugSetTurn(state: GameState, turn: number): GameState {
	if (!Number.isInteger(turn) || turn < 1) {
		throw new Error(`Invalid turn ${turn} — turns must be integers ≥ 1.`);
	}
	return { ...state, turn };
}

/** Name of the space a ship occupies (convenience for the HUD). */
export function spaceNameAt(position: number): string {
	return spaceAt(position).name;
}
