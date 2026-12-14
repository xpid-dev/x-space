/**
 * Space Monopoly — pure headless game engine.
 *
 * Every function here is pure: it takes a GameState and an optional RNG and
 * returns a new GameState (plus ordered events the view animates/logs from).
 * No Svelte, DOM, or browser imports. Dice, movement, wormholes, Earth grants,
 * Black Hole mechanics, interstellar cards, purchasing, rent, upgrades,
 * liquidation, bankruptcy, Hostile Takeover, the Round Turn Limit, and
 * victory all flow through this file.
 */
import {
	BLACK_HOLE_SPACE,
	EARTH_GRANT,
	EARTH_INDEX,
	SPACE_BY_INDEX,
	SPACES,
	STARTING_CREDITS,
	WARP_DISTANCE,
} from "./board";
import { type CardDef, type DeckName, drawCard, initDecks, shuffleDeck } from "./cards";
import {
	canBuildOutpost,
	canBuildStarbase,
	computeRent,
	countOwnedGalaxies,
	countPlayerOutposts,
	countPlayerProperties,
	countPlayerStarbases,
	isPurchasable,
	mortgageValue,
	outpostCost,
	outpostValue,
	playerNetWorth,
	purchasePrice,
	starbaseCost,
	starbaseValue,
} from "./economy";
import type {
	ActiveOptions,
	GameEvent,
	GameOptions,
	GameState,
	LogEntry,
	PlayerCount,
	PlayerState,
	Rng,
	RollResult,
	Space,
} from "./types";
import { BOARD_SIZE, DEFAULT_PLAYER_COLORS, DEFAULT_SHIP_ICON, ESCAPE_THRUSTERS_ID } from "./types";

export const DEFAULT_STARTING_CREDITS = STARTING_CREDITS;
export const DEFAULT_EARTH_GRANT = EARTH_GRANT;

/** Rounds beyond which the Turn Limit ends the match. */
export const TURN_LIMIT_ROUNDS = 20;

const clone = (state: GameState): GameState => structuredClone(state);

const nextLogId = (state: GameState): number =>
	state.log.length ? state.log[state.log.length - 1].id + 1 : 1;

const pushLog = (
	state: GameState,
	kind: LogEntry["kind"],
	playerId: number | null,
	message: string,
): void => {
	const entry: LogEntry = { id: nextLogId(state), message, kind, playerId };
	state.log.push(entry);
	// Keep the log bounded — older entries scroll off the HUD.
	if (state.log.length > 60) state.log = state.log.slice(state.log.length - 60);
};

const spaceAt = (index: number): Space => SPACE_BY_INDEX[index % BOARD_SIZE];

const getSpaceName = (index: number): string => spaceAt(index).name;

const rollDie = (rng: Rng): number => 1 + Math.floor(rng() * 6);

export function getActivePlayer(state: GameState): PlayerState {
	return state.players[state.currentPlayerIndex];
}

function buildInitialProperties(): GameState["properties"] {
	const properties: GameState["properties"] = {};
	for (const space of SPACE_BY_INDEX) {
		if (isPurchasable(space)) {
			properties[space.id] = { ownerId: null, outposts: 0, starbase: false };
		}
	}
	return properties;
}

function parseActiveOptions(options: GameOptions | undefined): ActiveOptions {
	return {
		quickStart: options?.quickStart === true,
		turnLimit: options?.turnLimit === true,
		hostileTakeover: options?.hostileTakeover === true,
	};
}

/**
 * Deal 2 random unowned Planet/Moon properties to each player (Quick Start).
 * Every player receives exactly 2 properties, each space deals to at most one
 * player, and Galaxies are never dealt. The deal is logged once per player.
 */
function applyQuickStart(state: GameState, rng: Rng): void {
	const pool = shuffleDeck(
		SPACES.filter((s) => s.kind === "property").map((s) => s.id),
		rng,
	);
	const dealt = new Set<number>();
	for (const player of state.players) {
		const picks: number[] = [];
		for (const id of pool) {
			if (dealt.has(id)) continue;
			picks.push(id);
			dealt.add(id);
			if (picks.length >= 2) break;
		}
		for (const id of picks) {
			state.properties[id].ownerId = player.id;
		}
		const names = picks.map((id) => getSpaceName(id)).join(" + ");
		pushLog(state, "buy", player.id, `${player.name} claims ${names} (Quick Start).`);
	}
}

export function createGame(playerCount: PlayerCount, options: GameOptions = {}): GameState {
	const rng = options.rng ?? Math.random;
	const activeOptions = parseActiveOptions(options);
	const players: PlayerState[] = Array.from({ length: playerCount }, (_, id) => {
		const name = options.names?.[id]?.trim() || `Player ${id + 1}`;
		const color = options.colors?.[id] ?? DEFAULT_PLAYER_COLORS[id % DEFAULT_PLAYER_COLORS.length];
		const icon = options.icons?.[id] ?? DEFAULT_SHIP_ICON;
		return {
			id,
			name,
			color: color || DEFAULT_PLAYER_COLORS[id % DEFAULT_PLAYER_COLORS.length],
			icon: icon || DEFAULT_SHIP_ICON,
			position: EARTH_INDEX,
			credits: DEFAULT_STARTING_CREDITS,
			bankrupt: false,
			inBlackHole: false,
			blackHoleTurns: 0,
			keepCards: [],
		};
	});
	const state: GameState = {
		playerCount,
		players,
		currentPlayerIndex: 0,
		turnNumber: 1,
		roundNumber: 1,
		lastRoll: null,
		awaitingEscape: null,
		properties: buildInitialProperties(),
		pendingPurchase: null,
		pendingUpgrade: null,
		pendingLiquidation: null,
		pendingCard: null,
		pendingTakeover: null,
		victory: null,
		rolledThisTurn: false,
		options: activeOptions,
		decks: initDecks(rng),
		log: [],
	};
	if (activeOptions.quickStart) {
		applyQuickStart(state, rng);
	}
	pushLog(state, "turn", 0, `Match started — ${state.players[0].name} takes the helm.`);
	return state;
}

/**
 * Compute the positions passed through while moving `steps` space(s) from `from`.
 * Includes the destination, excludes the origin. Negative deltas retreat.
 */
export function computePath(from: number, steps: number): number[] {
	const path: number[] = [];
	let pos = from;
	const dir = steps >= 0 ? 1 : -1;
	for (let i = 0; i < Math.abs(steps); i++) {
		pos = (pos + dir + BOARD_SIZE) % BOARD_SIZE;
		path.push(pos);
	}
	return path;
}

/**
 * Apply a computed waypoint path to a player: position, wormhole warp (once),
 * Earth grant (once per roll), Black Hole trap. Returns the full path (including
 * warp waypoints) used for animation.
 */
function applyMovementPath(
	player: PlayerState,
	path: number[],
	state: GameState,
	events: GameEvent[],
	opts: { warp?: boolean; grantEarth?: boolean; logMessage?: string } = {},
): number[] {
	const optsWarp = opts.warp !== false;
	const optsGrant = opts.grantEarth !== false;
	if (path.length === 0) return [];
	player.position = path[path.length - 1];

	let fullPath = [...path];
	const landed = spaceAt(player.position);
	let warpEvent: GameEvent | null = null;
	if (optsWarp && landed.kind === "wormhole") {
		const warpPath = computePath(player.position, WARP_DISTANCE);
		player.position = warpPath[warpPath.length - 1];
		fullPath = [...fullPath, ...warpPath];
		warpEvent = { type: "warp", playerId: player.id, path: warpPath, via: landed.id as 7 | 21 };
	}

	const grantEarth =
		optsGrant && fullPath.includes(EARTH_INDEX) && !events.some((e) => e.type === "earth-grant");
	if (grantEarth) {
		player.credits += EARTH_GRANT;
	}

	events.push({ type: "move", playerId: player.id, path: fullPath });
	pushLog(
		state,
		"move",
		player.id,
		opts.logMessage ??
			`${player.name} advances ${fullPath.length} ${fullPath.length === 1 ? "space" : "spaces"} → ${getSpaceName(fullPath[fullPath.length - 1])}.`,
	);

	if (grantEarth) {
		events.push({ type: "earth-grant", playerId: player.id, amount: EARTH_GRANT });
		pushLog(
			state,
			"grant",
			player.id,
			`${player.name} collects the Mission Grant (+${EARTH_GRANT} Cr).`,
		);
	}

	if (warpEvent) {
		events.push(warpEvent);
		pushLog(
			state,
			"warp",
			player.id,
			`${player.name} warps through ${landed.name} to ${getSpaceName(player.position)}.`,
		);
	}

	const finalSpace = spaceAt(player.position);
	if (finalSpace.kind === "blackhole") {
		player.inBlackHole = true;
		player.blackHoleTurns = 1;
		events.push({ type: "trapped", playerId: player.id });
		pushLog(state, "trap", player.id, `${player.name} is trapped in the Event Horizon.`);
	}

	return fullPath;
}

/**
 * Apply a full movement (Earth grant, warp, trap) for the active turn.
 * Returns the full waypoint list (origin excluded, warp waypoints included).
 */
function applyMovement(
	player: PlayerState,
	total: number,
	state: GameState,
	events: GameEvent[],
): number[] {
	const origin = player.position;
	const normalPath = computePath(origin, total);
	return applyMovementPath(player, normalPath, state, events, { warp: true, grantEarth: true });
}

/**
 * Apply a card-move effect.
 * `teleport` jumps the ship directly to a space (no Earth grant — the ship does
 * not pass through Earth's orbit); `move` advances the ship along the loop with
 * the standard grant/warp/trap rules. Returns the card-move waypoints.
 */
function applyCardMove(
	player: PlayerState,
	path: number[],
	state: GameState,
	events: GameEvent[],
	opts: { warp: boolean; grantEarth: boolean; logMessage?: string },
): number[] {
	if (path.length === 0) return [];
	return applyMovementPath(player, path, state, events, opts);
}

/** Count the outposts/starbase/galaxy/property holdings the owner has. */
function outpostCountOf(state: GameState, playerId: number): number {
	return countPlayerOutposts(state, playerId);
}

/** The Escape Thrusters card is the only kept card; identity by catalog id. */
export function hasEscapeThrusters(player: PlayerState): boolean {
	return player.keepCards.includes(ESCAPE_THRUSTERS_ID);
}

/** Apply a drawn card's effect. Movement effects return their waypoints. */
function applyCardEffect(
	player: PlayerState,
	card: CardDef,
	state: GameState,
	events: GameEvent[],
): number[] {
	const effect = card.effect;
	switch (effect.type) {
		case "grant":
			player.credits += effect.amount;
			return [];
		case "pay":
			player.credits -= effect.amount;
			return [];
		case "grantPerGalaxy":
			player.credits += effect.amount * countOwnedGalaxies(state, player.id);
			return [];
		case "grantPerOutpost":
			player.credits += effect.amount * outpostCountOf(state, player.id);
			return [];
		case "grantPerStarbase":
			player.credits += effect.amount * countPlayerStarbases(state, player.id);
			return [];
		case "grantPerProperty":
			player.credits += effect.amount * countPlayerProperties(state, player.id);
			return [];
		case "payPerOutpost": {
			const cost = effect.amount * outpostCountOf(state, player.id);
			player.credits -= cost;
			return [];
		}
		case "payPerStarbase": {
			const cost = effect.amount * countPlayerStarbases(state, player.id);
			player.credits -= cost;
			return [];
		}
		case "teleport": {
			const target = effect.to;
			return applyCardMove(player, [target], state, events, {
				warp: false,
				grantEarth: false,
				logMessage: `${player.name} is pulled directly to ${getSpaceName(target)}.`,
			});
		}
		case "move": {
			const path = computePath(player.position, effect.delta);
			if (path.length === 0) return [];
			const dir = effect.delta > 0 ? "advances" : "retreats";
			return applyCardMove(player, path, state, events, {
				warp: true,
				grantEarth: true,
				logMessage: `${player.name} ${dir} ${path.length} ${path.length === 1 ? "space" : "spaces"} → ${getSpaceName(path[path.length - 1])}.`,
			});
		}
		case "keep":
			// The card was added to the ship's hold in drawAndApplyCard — nothing to do.
			return [];
	}
}

/**
 * Draw a card from `space.deck` and apply its effect. Returns the card-move
 * waypoints (origin excluded). Sets `pendingCard` so the view can present the
 * card dialog; the purchase/rent/trap resolution runs after the effect
 * completes.
 */
function drawAndApplyCard(
	state: GameState,
	player: PlayerState,
	space: Space & { deck: DeckName },
	events: GameEvent[],
	rng: Rng,
): number[] {
	const draw = drawCard(state.decks[space.deck], rng);
	state.decks[space.deck] = draw.deck;
	if (!draw.card) {
		pushLog(
			state,
			"card",
			player.id,
			`${player.name} draws from ${space.name} — the deck is exhausted.`,
		);
		return [];
	}
	const card = draw.card;
	const kept = card.effect.type === "keep";
	if (card.effect.type === "keep") {
		player.keepCards.push(card.effect.keep);
	}
	events.push({ type: "card", playerId: player.id, cardId: card.id, deck: space.deck, kept });
	pushLog(state, "card", player.id, `${player.name} draws ${card.title} — ${card.summary}.`);
	state.pendingCard = { cardId: card.id, deck: space.deck, playerId: player.id, kept };
	const cardPath = applyCardEffect(player, card, state, events);
	return cardPath;
}

/**
 * Settle the landing state after a move: card draws, purchase / upgrade / rent
 * resolution, or the trap fuel dialog. Trapped ships are left alone (handled
 * by the caller's awaitingEscape path). Returns the card-effect waypoints.
 */
function settleAfterMovement(
	state: GameState,
	player: PlayerState,
	events: GameEvent[],
	moveTotal: number,
	rng: Rng,
): number[] {
	// Freshly trapped — the player chooses fuel escape or staying put.
	if (player.inBlackHole) {
		const fuelCost = BLACK_HOLE_SPACE.fuelCost;
		state.awaitingEscape = {
			playerId: player.id,
			fuelCost,
			canAfford: player.credits >= fuelCost,
			canPlayThrusters: hasEscapeThrusters(player),
			moveTotal,
		};
		state.pendingPurchase = null;
		state.pendingUpgrade = null;
		state.pendingLiquidation = null;
		state.pendingTakeover = null;
		return [];
	}
	state.awaitingEscape = null;

	const space = spaceAt(player.position);
	if (space.kind === "card") {
		const cardPath = drawAndApplyCard(state, player, space, events, rng);
		if (player.inBlackHole) {
			// Trapped via the card — fuel or hold. The card dialog stays up first.
			const fuelCost = BLACK_HOLE_SPACE.fuelCost;
			state.awaitingEscape = {
				playerId: player.id,
				fuelCost,
				canAfford: player.credits >= fuelCost,
				canPlayThrusters: hasEscapeThrusters(player),
				moveTotal,
			};
			state.pendingPurchase = null;
			state.pendingUpgrade = null;
			state.pendingLiquidation = null;
			state.pendingTakeover = null;
			return cardPath;
		}
		resolveLanding(state, player, events);
		return cardPath;
	}

	resolveLanding(state, player, events);
	return [];
}

/**
 * Settle the landing state after a move: purchase / upgrade / rent resolution.
 * Trapped ships are left alone (handled by the caller's awaitingEscape path).
 */
function resolveLanding(state: GameState, player: PlayerState, events: GameEvent[]): void {
	const space = spaceAt(player.position);
	state.pendingTakeover = null;

	if (!isPurchasable(space)) {
		state.pendingPurchase = null;
		state.pendingUpgrade = null;
		state.pendingLiquidation = null;
		return;
	}

	const rec = state.properties[space.id];
	if (rec.ownerId === null) {
		// Unowned property / galaxy — the player must buy or pass.
		state.pendingPurchase = { spaceId: space.id, price: purchasePrice(space) };
		state.pendingUpgrade = null;
		state.pendingLiquidation = null;
		return;
	}

	if (rec.ownerId === player.id) {
		// Own property — offer the upgrade dialog. The dialog lists what is
		// buildable (or locked) and is always dismissible. Galaxies carry no upgrades.
		state.pendingUpgrade = space.kind === "property" ? { spaceId: space.id } : null;
		state.pendingPurchase = null;
		state.pendingLiquidation = null;
		return;
	}

	// Another player's space — Hostile Takeover (un-upgraded planets) first.
	if (
		state.options.hostileTakeover &&
		space.kind === "property" &&
		rec.outposts === 0 &&
		!rec.starbase
	) {
		state.pendingTakeover = {
			spaceId: space.id,
			ownerId: rec.ownerId,
			price: space.price * 2,
		};
		state.pendingPurchase = null;
		state.pendingUpgrade = null;
		state.pendingLiquidation = null;
		return;
	}

	// Rival's space — pay rent or fall into liquidation.
	state.pendingPurchase = null;
	state.pendingUpgrade = null;
	state.pendingTakeover = null;
	resolveRentOnRivalSpace(state, player, space, rec.ownerId, events);
}

/** Resolve rent on a rival's space: pay now, or open the liquidation prompt. */
function resolveRentOnRivalSpace(
	state: GameState,
	player: PlayerState,
	space: Space,
	ownerId: number,
	events: GameEvent[],
): void {
	const rent = computeRent(state, space, ownerId);
	if (rent <= 0) {
		state.pendingLiquidation = null;
		return;
	}
	if (player.credits >= rent) {
		const owner = state.players[ownerId];
		player.credits -= rent;
		owner.credits += rent;
		events.push({
			type: "rent",
			payerId: player.id,
			ownerId: owner.id,
			spaceId: space.id,
			amount: rent,
		});
		pushLog(
			state,
			"rent",
			player.id,
			`${player.name} pays ${owner.name} ${rent} Cr rent on ${space.name}.`,
		);
		state.pendingLiquidation = null;
	} else {
		state.pendingLiquidation = { spaceId: space.id, creditorId: ownerId, rentOwed: rent };
		pushLog(
			state,
			"rent",
			player.id,
			`${player.name} cannot cover ${rent} Cr rent on ${space.name} — liquidation required.`,
		);
	}
}

/**
 * Roll 2d6 and advance the active player.
 *
 * When the active player is trapped in the Black Hole:
 * - doubles  → escape and move
 * - non-doubles on trapped turn 1-2 → awaiting-fuel decision (see `payFuelAndMove`)
 * - non-doubles on trapped turn 3+   → paid escape is automatic if affordable
 *   (preferring kept Escape Thrusters); otherwise the ship stays trapped.
 */
export function rollDiceAndMove(state: GameState, rng: Rng = Math.random): RollResult {
	if (
		state.victory ||
		state.rolledThisTurn ||
		state.awaitingEscape ||
		state.pendingPurchase ||
		state.pendingUpgrade ||
		state.pendingLiquidation ||
		state.pendingCard ||
		state.pendingTakeover
	)
		return { state, events: [], path: [] };
	const newState = clone(state);
	const events: GameEvent[] = [];
	const playerIndex = newState.currentPlayerIndex;
	const player = newState.players[playerIndex];

	const die1 = rollDie(rng);
	const die2 = rollDie(rng);
	const total = die1 + die2;
	newState.lastRoll = { die1, die2 };
	newState.rolledThisTurn = true;

	events.push({ type: "roll", playerId: player.id, die1, die2 });
	pushLog(newState, "roll", player.id, `${player.name} rolls ${die1} + ${die2} = ${total}.`);

	let path: number[] = [];

	if (player.inBlackHole) {
		if (die1 === die2) {
			// Doubles escape — free the player and move.
			player.inBlackHole = false;
			player.blackHoleTurns = 0;
			events.push({ type: "escape", playerId: player.id, via: "doubles" });
			pushLog(newState, "escape", player.id, `${player.name} escapes the Black Hole on doubles.`);
			path = applyMovement(player, total, newState, events);
			const cardPath = settleAfterMovement(newState, player, events, total, rng);
			path = [...path, ...cardPath];
		} else {
			player.blackHoleTurns += 1;
			const fuelCost = BLACK_HOLE_SPACE.fuelCost;
			const autoPay = player.blackHoleTurns >= 3;
			const hasThrusters = hasEscapeThrusters(player);
			if (autoPay) {
				if (hasThrusters) {
					// Turn 3+ — auto-escape with kept Escape Thrusters (free).
					player.keepCards.splice(player.keepCards.indexOf(ESCAPE_THRUSTERS_ID), 1);
					player.inBlackHole = false;
					player.blackHoleTurns = 0;
					events.push({ type: "escape", playerId: player.id, via: "thrusters", thrusters: true });
					pushLog(
						newState,
						"escape",
						player.id,
						`${player.name} uses Escape Thrusters and escapes the Black Hole.`,
					);
					path = applyMovement(player, total, newState, events);
					const cardPath = settleAfterMovement(newState, player, events, total, rng);
					path = [...path, ...cardPath];
				} else if (player.credits >= fuelCost) {
					// Turn 3 — auto-pay fuel and escape.
					player.credits -= fuelCost;
					player.inBlackHole = false;
					player.blackHoleTurns = 0;
					events.push({ type: "escape", playerId: player.id, via: "fuel", fuelCost });
					pushLog(
						newState,
						"escape",
						player.id,
						`${player.name} pays ${fuelCost} Cr fuel and escapes the Black Hole.`,
					);
					path = applyMovement(player, total, newState, events);
					const cardPath = settleAfterMovement(newState, player, events, total, rng);
					path = [...path, ...cardPath];
				} else {
					// Third trapped turn and too broke to pay — stay trapped.
					events.push({ type: "staying-trapped", playerId: player.id });
					pushLog(
						newState,
						"trap",
						player.id,
						`${player.name} is trapped with no fuel to pay (${fuelCost} Cr).`,
					);
					newState.awaitingEscape = null;
					newState.pendingPurchase = null;
					newState.pendingUpgrade = null;
					newState.pendingLiquidation = null;
					newState.pendingTakeover = null;
				}
			} else {
				// Turns 1-2 of the trap — the player chooses to pay fuel or hold.
				newState.awaitingEscape = {
					playerId: player.id,
					fuelCost,
					canAfford: player.credits >= fuelCost,
					canPlayThrusters: hasEscapeThrusters(player),
					moveTotal: total,
				};
				newState.pendingPurchase = null;
				newState.pendingUpgrade = null;
				newState.pendingLiquidation = null;
				newState.pendingTakeover = null;
				events.push({ type: "awaiting-fuel", playerId: player.id, fuelCost });
				pushLog(
					newState,
					"awaiting-fuel",
					player.id,
					`${player.name} is trapped — pay ${fuelCost} Cr fuel or hold position.`,
				);
			}
		}
	} else {
		path = applyMovement(player, total, newState, events);
		const cardPath = settleAfterMovement(newState, player, events, total, rng);
		path = [...path, ...cardPath];
	}

	return { state: newState, events, path };
}

/**
 * Pay fuel and escape the Black Hole. Only valid when the last roll left the
 * player in an awaiting-fuel state. Pays the fuel, frees the ship, and moves
 * by the roll's total — exactly like the doubles-escape path.
 */
export function payFuelAndMove(state: GameState, rng: Rng = Math.random): RollResult {
	const newState = clone(state);
	const esc = newState.awaitingEscape;
	if (!esc) return { state, events: [], path: [] };

	const player = newState.players[esc.playerId];
	if (player.credits < esc.fuelCost) {
		// Unaffordable — hold position (the UI disables this path, but stay safe).
		newState.awaitingEscape = null;
		pushLog(newState, "trap", player.id, `${player.name} holds position — no fuel to pay.`);
		return { state: newState, events: [], path: [] };
	}

	player.credits -= esc.fuelCost;
	player.inBlackHole = false;
	player.blackHoleTurns = 0;
	newState.awaitingEscape = null;

	const events: GameEvent[] = [];
	events.push({ type: "escape", playerId: player.id, via: "fuel", fuelCost: esc.fuelCost });
	pushLog(
		newState,
		"escape",
		player.id,
		`${player.name} pays ${esc.fuelCost} Cr fuel and escapes the Black Hole.`,
	);
	const path = applyMovement(player, esc.moveTotal, newState, events);
	const cardPath = settleAfterMovement(newState, player, events, esc.moveTotal, rng);
	return { state: newState, events, path: [...path, ...cardPath] };
}

/**
 * Play a kept Escape Thrusters card — the ship escapes the Black Hole for free.
 * Only valid when awaiting escape. Moves by the roll's total — exactly like
 * the fuel path.
 */
export function playEscapeThrusters(state: GameState, rng: Rng = Math.random): RollResult {
	const newState = clone(state);
	const esc = newState.awaitingEscape;
	if (!esc) return { state, events: [], path: [] };

	const player = newState.players[esc.playerId];
	if (!hasEscapeThrusters(player)) {
		return { state: newState, events: [], path: [] };
	}

	player.keepCards.splice(player.keepCards.indexOf(ESCAPE_THRUSTERS_ID), 1);
	player.inBlackHole = false;
	player.blackHoleTurns = 0;
	newState.awaitingEscape = null;

	const events: GameEvent[] = [];
	events.push({ type: "escape", playerId: player.id, via: "thrusters", thrusters: true });
	pushLog(
		newState,
		"escape",
		player.id,
		`${player.name} uses Escape Thrusters and escapes the Black Hole for free.`,
	);
	const path = applyMovement(player, esc.moveTotal, newState, events);
	const cardPath = settleAfterMovement(newState, player, events, esc.moveTotal, rng);
	return { state: newState, events, path: [...path, ...cardPath] };
}

/**
 * Dismiss the pending card dialog without changing the ship's fate. No-op
 * when no card is pending. Card effects are applied at draw time — this only
 * clears the dialog.
 */
export function dismissCard(state: GameState): RollResult {
	if (!state.pendingCard) return { state, events: [], path: [] };
	const newState = clone(state);
	newState.pendingCard = null;
	return { state: newState, events: [], path: [] };
}

// ── Milestone 2: purchasing, upgrades, rent & liquidation ────────────────────

/** Next active (non-bankrupt) player index after `fromIndex`, wrapping. */
function nextActiveIndex(state: GameState, fromIndex: number): number {
	const n = state.players.length;
	for (let i = 1; i <= n; i++) {
		const idx = (fromIndex + i) % n;
		if (!state.players[idx].bankrupt) return idx;
	}
	return fromIndex; // defensive; victory would have been set instead
}

function logTurn(state: GameState, player: PlayerState): void {
	pushLog(state, "turn", player.id, `${player.name}'s turn.`);
}

/**
 * Settle the pending liquidation if the active player can now cover the rent.
 * Transfers the rent to the creditor and closes the dialog. Returns true if
 * the rent was paid.
 */
function settleLiquidation(state: GameState, events: GameEvent[]): boolean {
	const liq = state.pendingLiquidation;
	if (!liq) return false;
	const player = state.players[state.currentPlayerIndex];
	if (player.credits < liq.rentOwed) return false;
	const creditor = state.players[liq.creditorId];
	player.credits -= liq.rentOwed;
	creditor.credits += liq.rentOwed;
	events.push({
		type: "rent",
		payerId: player.id,
		ownerId: creditor.id,
		spaceId: liq.spaceId,
		amount: liq.rentOwed,
	});
	pushLog(
		state,
		"rent",
		player.id,
		`${player.name} pays ${creditor.name} ${liq.rentOwed} Cr rent on ${spaceAt(liq.spaceId).name}.`,
	);
	state.pendingLiquidation = null;
	return true;
}

/** Advance the turn or close out the match (victory) after bankruptcy. */
function resolveAfterBankruptcy(state: GameState, player: PlayerState, events: GameEvent[]): void {
	const active = state.players.filter((p) => !p.bankrupt);
	state.awaitingEscape = null;
	state.pendingPurchase = null;
	state.pendingUpgrade = null;
	state.pendingLiquidation = null;
	state.pendingCard = null;
	state.pendingTakeover = null;
	if (active.length <= 1) {
		const winner = active[0] ?? player;
		state.victory = { winnerId: winner.id, reason: "last-standing" };
		state.currentPlayerIndex = state.players.findIndex((p) => p.id === winner.id);
		events.push({ type: "victory", winnerId: winner.id });
		pushLog(state, "victory", winner.id, `${winner.name} wins the match across the galaxy!`);
		return;
	}
	state.currentPlayerIndex = nextActiveIndex(state, state.currentPlayerIndex);
	state.turnNumber += 1;
	state.rolledThisTurn = false;
	logTurn(state, state.players[state.currentPlayerIndex]);
}

/** Buy the pending unowned space. Returns a no-op result when unaffordable. */
export function buySpace(state: GameState): RollResult {
	const newState = clone(state);
	const esc = newState.pendingPurchase;
	if (!esc) return { state, events: [], path: [] };
	const player = newState.players[newState.currentPlayerIndex];
	const space = spaceAt(esc.spaceId);
	if (player.credits < esc.price) {
		return { state: newState, events: [], path: [] };
	}
	player.credits -= esc.price;
	newState.properties[esc.spaceId].ownerId = player.id;
	newState.pendingPurchase = null;
	const events: GameEvent[] = [
		{ type: "purchase", playerId: player.id, spaceId: space.id, price: esc.price },
	];
	pushLog(newState, "buy", player.id, `${player.name} acquires ${space.name} for ${esc.price} Cr.`);
	return { state: newState, events, path: [] };
}

/** Pass on the pending unowned space — no cost, ownership remains unowned. */
export function passSpace(state: GameState): RollResult {
	const newState = clone(state);
	const esc = newState.pendingPurchase;
	if (!esc) return { state, events: [], path: [] };
	const player = newState.players[newState.currentPlayerIndex];
	const space = spaceAt(esc.spaceId);
	newState.pendingPurchase = null;
	const events: GameEvent[] = [{ type: "pass-purchase", playerId: player.id, spaceId: space.id }];
	pushLog(newState, "pass", player.id, `${player.name} passes on ${space.name}.`);
	return { state: newState, events, path: [] };
}

/** Buy the competing un-upgraded planet at 2× base price (Hostile Takeover). */
export function buyTakeover(state: GameState): RollResult {
	const newState = clone(state);
	const esc = newState.pendingTakeover;
	if (!esc) return { state, events: [], path: [] };
	const player = newState.players[newState.currentPlayerIndex];
	const owner = newState.players[esc.ownerId];
	const space = spaceAt(esc.spaceId);
	if (!owner || owner.id === player.id) return { state: newState, events: [], path: [] };
	if (player.credits < esc.price) return { state: newState, events: [], path: [] };

	player.credits -= esc.price;
	owner.credits += esc.price;
	const rec = newState.properties[esc.spaceId];
	rec.ownerId = player.id;
	rec.outposts = 0;
	rec.starbase = false;
	newState.pendingTakeover = null;
	const events: GameEvent[] = [
		{
			type: "takeover",
			playerId: player.id,
			spaceId: space.id,
			ownerId: owner.id,
			price: esc.price,
		},
	];
	pushLog(
		newState,
		"takeover",
		player.id,
		`${player.name} takes ${space.name} from ${owner.name} for ${esc.price} Cr.`,
	);
	return { state: newState, events, path: [] };
}

/**
 * Decline the takeover prompt — rent is due to the rival, exactly as if the
 * prompt had never appeared.
 */
export function passTakeover(state: GameState): RollResult {
	const newState = clone(state);
	const esc = newState.pendingTakeover;
	if (!esc) return { state, events: [], path: [] };
	const player = newState.players[newState.currentPlayerIndex];
	const space = spaceAt(esc.spaceId);
	newState.pendingTakeover = null;
	const events: GameEvent[] = [];
	pushLog(newState, "pass", player.id, `${player.name} declines the takeover of ${space.name}.`);
	resolveRentOnRivalSpace(newState, player, space, esc.ownerId, events);
	return { state: newState, events, path: [] };
}

/** Build an upgrade on the pending owned property. */
export function buildUpgrade(state: GameState, kind: "outpost" | "starbase"): RollResult {
	const newState = clone(state);
	const esc = newState.pendingUpgrade;
	if (!esc) return { state, events: [], path: [] };
	const player = newState.players[newState.currentPlayerIndex];
	const space = spaceAt(esc.spaceId);
	if (space.kind !== "property") return { state: newState, events: [], path: [] };
	const rec = newState.properties[esc.spaceId];
	if (!rec || rec.ownerId !== player.id) return { state: newState, events: [], path: [] };

	const events: GameEvent[] = [];
	if (kind === "outpost") {
		if (!canBuildOutpost(rec)) return { state: newState, events: [], path: [] };
		const cost = outpostCost(space);
		if (player.credits < cost) return { state: newState, events: [], path: [] };
		player.credits -= cost;
		rec.outposts += 1;
		const total = rec.outposts;
		events.push({ type: "upgrade", playerId: player.id, spaceId: space.id, kind: "outpost", cost });
		pushLog(
			newState,
			"upgrade",
			player.id,
			`${player.name} builds Outpost ${total} on ${space.name} (${cost} Cr).`,
		);
	} else {
		if (!canBuildStarbase(newState, space, rec)) return { state: newState, events: [], path: [] };
		const cost = starbaseCost(space);
		if (player.credits < cost) return { state: newState, events: [], path: [] };
		player.credits -= cost;
		rec.outposts = 0;
		rec.starbase = true;
		events.push({
			type: "upgrade",
			playerId: player.id,
			spaceId: space.id,
			kind: "starbase",
			cost,
		});
		pushLog(
			newState,
			"upgrade",
			player.id,
			`${player.name} builds the Starbase on ${space.name} (${cost} Cr).`,
		);
	}
	// Keep the dialog open — the player may build another tier or Continue.
	return { state: newState, events, path: [] };
}

/** Dismiss the pending upgrade prompt without building. */
export function dismissPendingUpgrade(state: GameState): RollResult {
	const newState = clone(state);
	if (!newState.pendingUpgrade) return { state, events: [], path: [] };
	newState.pendingUpgrade = null;
	return { state: newState, events: [], path: [] };
}

/**
 * Sell an upgrade during the liquidation prompt. Selling an outpost returns
 * 50% of its cost; selling the Starbase returns 50% of its cost and drops the
 * space back to 0 outposts. Settles the rent automatically once affordable.
 */
export function sellUpgrade(
	state: GameState,
	spaceId: number,
	kind: "outpost" | "starbase",
): RollResult {
	const newState = clone(state);
	const liq = newState.pendingLiquidation;
	if (!liq) return { state, events: [], path: [] };
	const player = newState.players[newState.currentPlayerIndex];
	const space = spaceAt(spaceId);
	if (space.kind !== "property") return { state: newState, events: [], path: [] };
	const rec = newState.properties[spaceId];
	if (!rec || rec.ownerId !== player.id) return { state: newState, events: [], path: [] };

	const events: GameEvent[] = [];
	if (kind === "outpost") {
		if (rec.outposts < 1) return { state: newState, events: [], path: [] };
		rec.outposts -= 1;
		const proceeds = outpostValue(space);
		player.credits += proceeds;
		events.push({ type: "sell-upgrade", playerId: player.id, spaceId, kind: "outpost", proceeds });
		pushLog(
			newState,
			"sell",
			player.id,
			`${player.name} sells an Outpost on ${space.name} (+${proceeds} Cr).`,
		);
	} else {
		if (!rec.starbase) return { state: newState, events: [], path: [] };
		rec.starbase = false;
		rec.outposts = 0;
		const proceeds = starbaseValue(space);
		player.credits += proceeds;
		events.push({ type: "sell-upgrade", playerId: player.id, spaceId, kind: "starbase", proceeds });
		pushLog(
			newState,
			"sell",
			player.id,
			`${player.name} sells the Starbase on ${space.name} (+${proceeds} Cr).`,
		);
	}
	settleLiquidation(newState, events);
	return { state: newState, events, path: [] };
}

/**
 * Mortgage a property during the liquidation prompt. Releases ownership to the
 * board and returns 50% of the property price. Settles rent when affordable.
 */
export function mortgageSpace(state: GameState, spaceId: number): RollResult {
	const newState = clone(state);
	const liq = newState.pendingLiquidation;
	if (!liq) return { state, events: [], path: [] };
	const player = newState.players[newState.currentPlayerIndex];
	const space = spaceAt(spaceId);
	if (space.kind !== "property") return { state: newState, events: [], path: [] };
	const rec = newState.properties[spaceId];
	if (!rec || rec.ownerId !== player.id) return { state: newState, events: [], path: [] };

	rec.ownerId = null;
	rec.outposts = 0;
	rec.starbase = false;
	const proceeds = mortgageValue(space);
	player.credits += proceeds;
	const events: GameEvent[] = [{ type: "mortgage", playerId: player.id, spaceId, proceeds }];
	pushLog(
		newState,
		"mortgage",
		player.id,
		`${player.name} mortgages ${space.name} (+${proceeds} Cr).`,
	);
	settleLiquidation(newState, events);
	return { state: newState, events, path: [] };
}

/**
 * Declare bankruptcy from the liquidation prompt. Transfers remaining credits
 * to the creditor, releases the ship's properties to unowned, and skips the
 * player. Triggers victory when one player remains.
 */
export function declareBankruptcy(state: GameState): RollResult {
	const newState = clone(state);
	const liq = newState.pendingLiquidation;
	if (!liq) return { state, events: [], path: [] };
	const playerIndex = newState.currentPlayerIndex;
	const player = newState.players[playerIndex];
	const creditor = newState.players[liq.creditorId];

	const released: number[] = [];
	for (const space of SPACE_BY_INDEX) {
		const rec = newState.properties[space.id];
		if (rec && rec.ownerId === player.id) {
			rec.ownerId = null;
			rec.outposts = 0;
			rec.starbase = false;
			released.push(space.id);
		}
	}

	const events: GameEvent[] = [];
	const creditorId = creditor ? creditor.id : null;
	if (creditor) creditor.credits += player.credits;
	player.credits = 0;
	player.bankrupt = true;
	player.inBlackHole = false;
	player.blackHoleTurns = 0;
	newState.awaitingEscape = null;
	newState.pendingPurchase = null;
	newState.pendingUpgrade = null;
	newState.pendingLiquidation = null;
	newState.pendingCard = null;
	newState.pendingTakeover = null;
	events.push({ type: "bankrupt", playerId: player.id, creditorId, releasedSpaceIds: released });
	pushLog(
		newState,
		"bankrupt",
		player.id,
		creditor
			? `${player.name} is bankrupt — remaining credits go to ${creditor.name} and properties are released.`
			: `${player.name} is bankrupt — properties are released.`,
	);
	resolveAfterBankruptcy(newState, player, events);
	return { state: newState, events, path: [] };
}

/**
 * Advance to the next active player. Clears a pending fuel decision (hold the
 * position) without moving the ship. Skips bankrupt ships and never runs once
 * a winner exists.
 *
 * When the Turn Limit is active and the wrap carries the match past
 * TURN_LIMIT_ROUNDS (20) rounds, the match ends — highest net worth wins.
 */
export function endTurn(state: GameState): GameState {
	if (state.victory) return state;
	// Blocked while a forced dialog is open — the player must resolve it first.
	if (
		state.pendingPurchase ||
		state.pendingUpgrade ||
		state.pendingLiquidation ||
		state.pendingCard ||
		state.pendingTakeover
	)
		return state;
	const newState = clone(state);
	newState.awaitingEscape = null;
	newState.pendingPurchase = null;
	newState.pendingUpgrade = null;
	newState.pendingLiquidation = null;
	newState.pendingCard = null;
	newState.pendingTakeover = null;
	const before = newState.currentPlayerIndex;
	const activeIds = newState.players.filter((p) => !p.bankrupt).map((p) => p.id);
	const lowestActive = Math.min(...activeIds);
	const next = nextActiveIndex(newState, before);
	const wrapped = next === lowestActive && before !== lowestActive;
	newState.currentPlayerIndex = next;

	if (wrapped) {
		newState.roundNumber += 1;
		if (newState.options.turnLimit && newState.roundNumber > TURN_LIMIT_ROUNDS) {
			// Match ends — highest net worth wins (ties broken by earliest position).
			let winnerId = -1;
			let winnerWorth = -Infinity;
			for (const player of newState.players) {
				const worth = playerNetWorth(newState, player.id);
				if (worth > winnerWorth) {
					winnerWorth = worth;
					winnerId = player.id;
				}
			}
			if (winnerId >= 0) {
				const winner = newState.players[winnerId];
				newState.victory = { winnerId: winner.id, reason: "turn-limit" };
				newState.currentPlayerIndex = newState.players.findIndex((p) => p.id === winner.id);
				newState.rolledThisTurn = false;
				pushLog(
					newState,
					"victory",
					winner.id,
					`${winner.name} wins after ${TURN_LIMIT_ROUNDS} rounds with ${winnerWorth.toLocaleString()} Cr in net worth!`,
				);
				return newState;
			}
		}
	}

	newState.turnNumber += 1;
	newState.rolledThisTurn = false;
	logTurn(newState, newState.players[next]);
	return newState;
}
