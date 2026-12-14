/**
 * Pure, synchronous rule transitions for Space Monopoly.
 *
 * Every function treats `GameState` as an immutable-by-convention value:
 * each transition clones the state, modifies the clone, and returns it, so
 * callers can freely compare before/after (purity is unit-tested). The UI
 * layer rolls its own dice (see `rollDice`/`Rng`), calls `rollDiceAndMove`,
 * and then animates toward the settled result — the engine knows nothing
 * about animation, DOM, or time.
 *
 * Milestone 3 adds the card decks (drawn on Anomaly/Transmission landings,
 * cycled through their discard piles, never repeating mid-cycle), the Escape
 * Thrusters keepable, and the bookkeeping the optional Fast-Pace Modifiers
 * need (Quick Start dealing, per-crew turn counts for the Turn Limit).
 */

import {
	BLACK_HOLE_INDEX,
	BOARD,
	DEFAULT_CREW,
	EARTH_GRANT,
	EARTH_INDEX,
	FUEL_ESCAPE_COST,
	STARTING_CREDITS,
	WORMHOLE_ALPHA,
	WORMHOLE_BETA,
} from "./board";
import { CARD_BY_ID, createDecks, deckLabel, isKeepable, takeTop } from "./cards";
import { applyLandingEffects, deedsOwned, winnerId } from "./economy";
import { shuffle } from "./rng";
import type {
	CardDef,
	DeckId,
	Decks,
	Die,
	GameState,
	LogEntry,
	MoveKind,
	Player,
	PlayerCount,
	Rng,
	SpeedModifiers,
} from "./types";
import { SPACE_COUNT } from "./types";

/** A trapped ship escapes on doubles, or burns fuel on its third trapped turn. */
const TRAPPED_ESCAPE_TURN = 3;

/** Keep only the freshest activity-log lines (the Center HUD shows ~6). */
const LOG_CAP = 24;

/** A single 2d6 roll as raw faces — also the shape of the E2E test seam's forced dice. */
export type Dice = readonly [Die, Die];

/* --------------------------------- construction -------------------------------- */

export interface GameOptions {
	/** Override the default crew (unit-test seam; the Setup screen picks a roster per match). */
	readonly crew?: readonly { name: string; color: string; icon: string }[];
	/** Seedable randomness for deck shuffling / Quick Start dealing (defaults to Math.random). */
	readonly rng?: Rng;
	/** Fast-Pace Modifiers to enable (all default OFF — never silently flipped on). */
	readonly modifiers?: Partial<SpeedModifiers>;
	/** Test seam: replace the deck draw stacks outright (first entry draws next). */
	readonly decks?: Decks;
}

/**
 * Create a fresh match: 2–4 ships begin docked at Earth, flush with credits,
 * both card decks shuffled, and (with the Quick Start modifier) each crew
 * already dealt two random unowned deeds.
 */
export function createGame(playerCount: PlayerCount = 2, opts: GameOptions = {}): GameState {
	if (playerCount < 2 || playerCount > 4) {
		throw new RangeError(`createGame needs 2, 3 or 4 players (got ${playerCount})`);
	}
	const rng = opts.rng ?? Math.random;
	const crew = opts.crew ?? DEFAULT_CREW;
	const players: Player[] = [];
	for (let i = 0; i < playerCount; i++) {
		const member = crew[i % crew.length];
		players.push({
			id: `p${i}`,
			name: member.name,
			color: member.color,
			icon: member.icon ?? "✦",
			credits: STARTING_CREDITS,
			position: EARTH_INDEX,
			inBlackHole: false,
			blackHoleTurns: 0,
			bankrupt: false,
			hand: [],
		});
	}
	const s: GameState = {
		players,
		currentPlayerIndex: 0,
		phase: "roll",
		dice: null,
		lastMove: null,
		log: [],
		nextLogId: 1,
		turn: 1,
		properties: {},
		prompt: null,
		decks: opts.decks ?? createDecks(rng),
		modifiers: { quickStart: false, turnLimit: false, hostileTakeover: false, ...opts.modifiers },
		turnsTaken: Object.fromEntries(players.map((p) => [p.id, 0])),
	};
	if (s.modifiers.quickStart) dealQuickStart(s, rng);
	return s;
}

/** Quick Start: deal every crew two random unowned deeds, free of charge. */
function dealQuickStart(state: GameState, rng: Rng): void {
	const pool = shuffle(
		BOARD.filter((s) => s.type === "property").map((s) => s.index),
		rng,
	);
	for (const [i, p] of state.players.entries()) {
		for (const spaceIndex of pool.slice(i * 2, i * 2 + 2)) {
			state.properties[spaceIndex] = { ownerId: p.id, mortgaged: false, buildings: 0 };
			addLog(
				state,
				p.id,
				"info",
				`Quick Start — ${p.name} is dealt ${boardAtName(spaceIndex)}, no payment due.`,
			);
		}
	}
}

/* ----------------------------------- queries ----------------------------------- */

/** The player whose turn it is. */
export function currentPlayer(state: GameState): Player {
	return state.players[state.currentPlayerIndex] as Player;
}

/** True when the active ship must roll doubles to move (Event Horizon in M1). */
export function isHeld(state: GameState): boolean {
	return currentPlayer(state).inBlackHole;
}

/** True while the active ship holds a keepable Escape Thrusters card. */
export function hasEscapeThrusters(state: GameState): boolean {
	return currentPlayer(state).hand.some(
		(id) => CARD_BY_ID[id] !== undefined && isKeepable(CARD_BY_ID[id] as CardDef),
	);
}

/** Clockwise walk of `steps` spaces starting one step after `start` (wraps freely). */
export function pathFrom(start: number, steps: number): number[] {
	const path: number[] = [];
	for (let step = 1; step <= steps; step++) {
		path.push((start + step) % SPACE_COUNT);
	}
	return path;
}

/** Counter-clockwise walk of `steps` spaces (card "back N spaces" refunds). */
function pathBack(start: number, steps: number): number[] {
	const path: number[] = [];
	for (let step = 1; step <= steps; step++) {
		path.push((((start - step) % SPACE_COUNT) + SPACE_COUNT) % SPACE_COUNT);
	}
	return path;
}

/* --------------------------------- transitions --------------------------------- */

/** Roll 2d6 with the given randomness source (defaults to `Math.random`). */
export function rollDice(rng: Rng = Math.random): Dice {
	const face = (): Die => (Math.floor(rng() * 6) + 1) as Die;
	return [face(), face()];
}

/**
 * Resolve the active player's turn with `dice` (the caller supplies
 * randomness, so the engine stays deterministic under test): advance
 * clockwise `d1 + d2` spaces, resolving in order — any escape attempt from
 * the Event Horizon, the Earth Mission Grant (+200 ₡ on passing or landing),
 * a terminal Wormhole Warp, Black Hole capture on a direct hit, a card draw
 * on Anomaly/Transmission landings (drawn, applied, and chained travel
 * resolved), and the landing space's economy prompt (buy / build / rent /
 * liquidation / takeover). `rng` also feeds deck reshuffles when a draw
 * stack runs dry.
 */
export function rollDiceAndMove(state: GameState, dice: Dice, rng: Rng = Math.random): GameState {
	if (state.phase !== "roll") {
		throw new RangeError(`rollDiceAndMove called during the "${state.phase}" phase`);
	}
	if (winnerId(state) !== null) {
		throw new RangeError("rollDiceAndMove called after the match was decided");
	}
	const [d1, d2] = dice;
	if (d1 < 1 || d1 > 6 || d2 < 1 || d2 > 6) {
		throw new RangeError("rollDiceAndMove needs two die faces between 1 and 6");
	}

	const s = structuredClone(state);
	const p = s.players[s.currentPlayerIndex] as Player;
	s.dice = [d1, d2];

	const path: number[] = [];
	/** Mission-Grant credits paid during this move (drives the view's +200 CR flyby badge). */
	const paid = { grant: 0 };
	let kind: MoveKind;
	if (p.inBlackHole) {
		kind = resolveHeldTurn(s, p, dice, path, paid);
	} else {
		travel(s, p, d1 + d2, path, paid);
		kind = p.inBlackHole ? "trapped" : "move";
	}

	// A ship that is no longer trapped resolves its landing space: card
	// draws, purchase/upgrade prompts, rent transfers, or a liquidation
	// prompt when the debt outruns the wallet. Card-travelled ships resolve
	// the destination's effects too (Hyperjump to an enemy Moon pays rent).
	if (!p.inBlackHole) {
		resolveLanding(s, p, p.position, path, rng, paid);
	}

	s.lastMove = { playerId: p.id, dice: [d1, d2], kind, path, grant: paid.grant };
	s.phase = "action";
	return s;
}

/**
 * Pay to break out of the Event Horizon (HUD action, roll phase only): burns
 * the fuel fee, frees the ship, and lets its same-turn roll move it normally.
 * Returns the state untouched when there is nothing to escape.
 */
export function payFuelEscape(state: GameState): GameState {
	if (state.phase !== "roll" || !isHeld(state)) return state;
	const s = structuredClone(state);
	const p = s.players[s.currentPlayerIndex] as Player;
	p.credits -= Math.min(FUEL_ESCAPE_COST, p.credits);
	p.inBlackHole = false;
	p.blackHoleTurns = 0;
	addLog(
		s,
		p.id,
		"info",
		`${p.name} burns ${FUEL_ESCAPE_COST} ₡ of fuel and breaks the Event Horizon's hold.`,
	);
	return s;
}

/**
 * Spend a kept Escape Thrusters card (HUD action, roll phase only): frees
 * the ship for free and returns the card to its deck's discard pile.
 * Returns the state untouched when there is nothing (or nobody) to escape.
 */
export function useEscapeThrusters(state: GameState): GameState {
	if (state.phase !== "roll" || !isHeld(state)) return state;
	const s = structuredClone(state);
	const p = s.players[s.currentPlayerIndex] as Player;
	const spent = p.hand.find(
		(id) => CARD_BY_ID[id] !== undefined && isKeepable(CARD_BY_ID[id] as CardDef),
	);
	if (spent === undefined) return state;
	p.hand = p.hand.filter((id) => id !== spent);
	s.decks.transmission.discard.push(spent);
	p.inBlackHole = false;
	p.blackHoleTurns = 0;
	addLog(
		s,
		p.id,
		"info",
		`${p.name} ignites Escape Thrusters — the Event Horizon releases the ship (card spent).`,
	);
	return s;
}

/** Clear an acknowledged card-display prompt (the dialog's "Continue" answer). */
export function acknowledgeCard(state: GameState): GameState {
	if (state.prompt?.kind !== "card") return state;
	const s = structuredClone(state);
	s.prompt = null;
	return s;
}

/**
 * Advance the active player to the next active player and reset turn flags.
 * Bankrupt (eliminated) crews are skipped, an unresolved dialog prompt must
 * be answered before the turn may be handed over, and the departing crew's
 * Turn-Limit counter ticks up (20 rounds each, when the modifier is on).
 */
export function endTurn(state: GameState): GameState {
	if (state.prompt !== null) {
		throw new RangeError("endTurn called with an unresolved prompt — answer the prompt first");
	}
	const s = structuredClone(state);
	const departing = s.players[s.currentPlayerIndex] as Player;
	s.turnsTaken[departing.id] = (s.turnsTaken[departing.id] ?? 0) + 1;
	const isActive = (p: Player): boolean => p !== undefined && !p.bankrupt; // eliminated crews are skipped
	let next = s.currentPlayerIndex;
	for (let step = 0; step < s.players.length; step++) {
		next = (next + 1) % s.players.length;
		if (isActive(s.players[next] as Player)) break;
	}
	s.currentPlayerIndex = next;
	s.phase = "roll";
	s.dice = null;
	s.lastMove = null;
	s.turn += 1;
	return s;
}

/* ----------------------------------- internals ---------------------------------- */

function boardAtName(index: number): string {
	const space = BOARD[((index % SPACE_COUNT) + SPACE_COUNT) % SPACE_COUNT] as { name: string };
	return space.name;
}

/**
 * Resolve a trapped ship's escape roll: doubles free it (it moves by the
 * roll); on the third trapped turn it auto-pays the fuel burn and limps
 * away; otherwise it stays held. Mutates the already-cloned state.
 */
function resolveHeldTurn(
	state: GameState,
	p: Player,
	dice: Dice,
	path: number[],
	paid: { grant: number },
): MoveKind {
	if (dice[0] === dice[1]) {
		free(p);
		travel(state, p, dice[0] + dice[1], path, paid);
		return "escape";
	}
	if (p.blackHoleTurns === TRAPPED_ESCAPE_TURN - 1) {
		// Third trapped turn: forced buy-out, capped at the remaining balance.
		p.credits -= Math.min(FUEL_ESCAPE_COST, p.credits);
		free(p);
		travel(state, p, dice[0] + dice[1], path, paid);
		addLog(state, p.id, "danger", `${p.name} burns fuel and limps clear of the Event Horizon.`);
		return "escape";
	}
	p.blackHoleTurns += 1;
	addLog(
		state,
		p.id,
		"danger",
		`Drift attempt failed — the Event Horizon holds (attempt ${p.blackHoleTurns}/${TRAPPED_ESCAPE_TURN}).`,
	);
	return "held";
}

function free(p: Player): void {
	p.inBlackHole = false;
	p.blackHoleTurns = 0;
}

/**
 * Travel `steps` spaces from `p.position` (negative = travelling backward —
 * backward legs never pay the Earth Mission Grant, in the spirit of
 * "Do not pass GO, do not collect $200"). Mutates the working clone and
 * extends the shared animation `path`.
 */
function travel(
	state: GameState,
	p: Player,
	steps: number,
	path: number[],
	paid: { grant: number },
): void {
	if (steps === 0) return;
	const leg = steps > 0 ? pathFrom(p.position, steps) : pathBack(p.position, -steps);
	arrive(state, p, leg, steps > 0, path, paid);
}

/** Direct warp to `target` (a single chord across the void, then landing effects). */
function jumpTo(
	state: GameState,
	p: Player,
	target: number,
	path: number[],
	paid: { grant: number },
): void {
	arrive(state, p, [target], true, path, paid);
}

/**
 * Resolve a travel leg: Earth grant (forward travel, pass or land) →
 * terminal Wormhole Warp (a gate landing never chains back into itself; the
 * exit chord crosses Earth and pays the grant) → Black Hole capture on a
 * direct hit. The final position is settled into `p.position`; every
 * waypoint (including warp chords) is appended to `path` for the view.
 */
function arrive(
	state: GameState,
	p: Player,
	leg: number[],
	forward: boolean,
	path: number[],
	paid: { grant: number },
): void {
	path.push(...leg);
	const landing = leg[leg.length - 1] as number;
	let bonus = 0;
	const grant = (text: string): void => {
		bonus += EARTH_GRANT;
		paid.grant += EARTH_GRANT;
		addLog(state, p.id, "gain", text);
	};

	if (forward) {
		if (landing === EARTH_INDEX) grant(`Earthfall — Mission Grant +${EARTH_GRANT} ₡.`);
		else if (leg.includes(EARTH_INDEX)) grant(`Passed Earth — Mission Grant +${EARTH_GRANT} ₡.`);
	}

	let end = landing;
	if (end === WORMHOLE_ALPHA) {
		// Terminal warp: the jump is a single chord across the void straight to Beta.
		path.push(WORMHOLE_BETA);
		end = WORMHOLE_BETA;
		addLog(state, p.id, "warp", `Warp Gate Alpha engaged — jump to space ${WORMHOLE_BETA}.`);
	} else if (end === WORMHOLE_BETA) {
		// The Beta chord crosses Earth's orbit, so the Mission Grant still pays.
		path.push(WORMHOLE_ALPHA);
		end = WORMHOLE_ALPHA;
		addLog(
			state,
			p.id,
			"warp",
			`Warp Gate Beta engaged — jump to space ${WORMHOLE_ALPHA}, en route to Earth.`,
		);
		grant(`Passed Earth (warp exit) — Mission Grant +${EARTH_GRANT} ₡.`);
	}

	if (end === BLACK_HOLE_INDEX) {
		p.inBlackHole = true;
		addLog(
			state,
			p.id,
			"danger",
			`Black Hole — locked in the Event Horizon. Roll doubles to break free, burn ${FUEL_ESCAPE_COST} ₡ of fuel, spend an Escape Thrusters card, or auto-escape on your third trapped turn.`,
		);
	}
	p.position = end;
	p.credits += bonus;
}

/**
 * Resolve what happens WHERE the ship settled. Card spaces draw from their
 * deck (with discard reshuffle); everything else defers to the economy
 * module's landing prompt logic (buy / build / rent / liquidation / takeover).
 */
function resolveLanding(
	state: GameState,
	ship: Player,
	spaceIndex: number,
	path: number[],
	rng: Rng,
	paid: { grant: number },
): void {
	const space = BOARD[((spaceIndex % SPACE_COUNT) + SPACE_COUNT) % SPACE_COUNT] as { type: string };
	if (space.type !== "anomaly" && space.type !== "transmission") {
		applyLandingEffects(state, ship, spaceIndex);
		return;
	}
	const deckId: DeckId = space.type;
	const card = takeTop(state.decks, deckId, rng);
	if (card === null) return;
	resolveCard(state, ship, card, spaceIndex, path, paid);
}

/**
 * Apply a drawn card's effect (the card already left the draw stack).
 * Travel cards resolve a second leg, exactly like a dice landing would —
 * including warp chaining, Black Hole capture and destination prompts. The
 * card-display prompt (which the dialog acknowledges with "Continue") only
 * appears when nothing more urgent is pending: a landing that resolved into
 * a buy/build/liquidate/takeover prompt keeps THAT prompt as the pending one
 * (the card itself always streams through the activity log).
 */
function resolveCard(
	state: GameState,
	ship: Player,
	card: CardDef,
	landingIndex: number,
	path: number[],
	paid: { grant: number },
): void {
	addLog(state, ship.id, cardTone(card), `${deckLabel(card.deck)} — ${card.name}: ${card.text}`);
	const e = card.effect;
	const travelled = e.kind === "advance" || e.kind === "back" || e.kind === "jumpTo";
	if (e.kind === "gain") ship.credits += e.credits;
	else if (e.kind === "pay") ship.credits -= Math.min(e.credits, ship.credits);
	else if (e.kind === "gainPerDeed") ship.credits += e.credits * deedsOwned(state, ship.id);
	else if (e.kind === "payPerDeed") {
		ship.credits -= Math.min(e.credits * deedsOwned(state, ship.id), ship.credits);
	} else if (e.kind === "keep") ship.hand.push(card.id);
	else if (e.kind === "jumpTo") jumpTo(state, ship, e.space, path, paid);
	else travel(state, ship, e.kind === "advance" ? e.steps : -e.steps, path, paid);

	if (travelled && !ship.inBlackHole) {
		applyLandingEffects(state, ship, ship.position);
	}
	if (state.prompt === null) {
		state.prompt = {
			kind: "card",
			playerId: ship.id,
			spaceIndex: landingIndex,
			deck: card.deck,
			cardId: card.id,
		};
	}
}

/** Log tone for a card line (keeps the activity log's colour language honest). */
function cardTone(card: CardDef): LogEntry["tone"] {
	const e = card.effect;
	if (e.kind === "jumpTo" && e.space === BLACK_HOLE_INDEX) return "danger";
	if (e.kind === "pay" || e.kind === "payPerDeed" || e.kind === "back") return "danger";
	if (e.kind === "gain" || e.kind === "gainPerDeed") return "gain";
	return "warp";
}

/** Append an activity-log line, capping the list so state stays small and persistence-safe. */
function addLog(state: GameState, playerId: string, tone: LogEntry["tone"], text: string): void {
	state.log.push({ id: state.nextLogId++, playerId, tone, text });
	if (state.log.length > LOG_CAP) state.log.splice(0, state.log.length - LOG_CAP);
}
