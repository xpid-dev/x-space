import { BUYABLE_INDICES, initialDecks, shuffle } from "./cards";
import { chargeRent } from "./debt";
import { netWorth, takeoverOffer } from "./economy";
import { EARTH_INDEX, movePlayer } from "./movement";
import { withPlayer } from "./players";
import {
	DEFAULT_MODIFIERS,
	type DiceRoll,
	type GameConfig,
	type GameState,
	type MoveEvent,
	type Ownership,
	type PlayerConfig,
	type PlayerState,
	type TransitionResult,
} from "./types";

export { spaceAt } from "./board";
// Movement constants stay reachable from the engine entry point (M1 contract).
export {
	BLACK_HOLE_INDEX,
	EARTH_INDEX,
	EARTH_PAYOUT,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
} from "./movement";
// Canonical type barrel: consumers import domain types from the engine entry point.
export type {
	AiProfileId,
	AuctionState,
	CardDeck,
	CardEffect,
	CardId,
	DeckState,
	DecksState,
	DiceRoll,
	GameConfig,
	GameState,
	LandingDecision,
	MoveEvent,
	Ownership,
	PendingDebt,
	PlayerConfig,
	PlayerController,
	PlayerState,
	Space,
	SpeedModifiers,
	Structure,
	TradeOffer,
	TransitionResult,
} from "./types";

/**
 * Pure, headless game engine orchestrator: movement pipeline, Black Hole,
 * turn cursor, match setup and the Turn Limit finish. Every transition is
 * immutable (returns a new state) and synchronous; dice and shuffles are
 * injectable so tests never touch Math.random.
 *
 * Documented defaults (two-way-door choices, see ENGINEERING.md §1):
 * - STARTING_CREDITS = 1500, EARTH_PAYOUT = 200 (spec), FUEL_COST = 100.
 * - Fuel floors credits at 0; only rent and card payments create debt.
 * - Economy rules live in economy.ts; movement in movement.ts; cards in
 *   cards.ts; this module owns setup, the roll pipeline, the Black Hole, and
 *   the turn cursor + round counting.
 *
 * Black Hole semantics (pinned):
 * - Landing on 14 traps the player with blackHoleTurns = 0; the landing roll does
 *   NOT count as a trapped turn.
 * - While trapped, each subsequent roll: doubles → release and move through the
 *   standard pipeline; otherwise blackHoleTurns += 1, and on the 3rd trapped turn
 *   the player auto-pays fuel and releases in place.
 * - Explicit payFuel() releases in place and ends the turn (escape = no move).
 * - Held Escape Thrusters (M3) release in place for free via useEscapeThrusters.
 *
 * Turn Limit (M3): `round` counts completed cycles of surviving players and
 * starts at 1; when the cursor wraps, the round increments. With the modifier
 * on, a round above TURN_LIMIT_ROUNDS ends the match immediately: highest net
 * worth (credits + base property value) wins, ties go to the earliest seat.
 */

export const STARTING_CREDITS = 1500;
export const FUEL_COST = 100;
/** Auto-release fires on the 3rd non-doubles trapped roll. */
export const BLACK_HOLE_RELEASE_TURNS = 3;
/** Turn Limit: completed rounds before the net-worth finish fires. */
export const TURN_LIMIT_ROUNDS = 20;
/** Quick Start deals this many unowned properties to each player. */
export const QUICK_START_DEALS = 2;

/** Default hotseat handles; the Setup screen edits copies of these. Seats start Human. */
export const DEFAULT_PLAYERS: readonly PlayerConfig[] = [
	{ name: "Nova", colorIndex: 0, iconIndex: 0, controller: "human", aiProfile: "conservative" },
	{ name: "Orion", colorIndex: 1, iconIndex: 1, controller: "human", aiProfile: "conservative" },
	{ name: "Vega", colorIndex: 2, iconIndex: 2, controller: "human", aiProfile: "conservative" },
	{ name: "Lyra", colorIndex: 3, iconIndex: 3, controller: "human", aiProfile: "conservative" },
];

export type PlayerCount = 2 | 3 | 4;

/** Roll two six-sided dice (platform RNG; tests inject explicit dice instead). */
export function randomDice(): DiceRoll {
	return [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];
}

export function diceTotal(dice: DiceRoll): number {
	return dice[0] + dice[1];
}

export function isDoubles(dice: DiceRoll): boolean {
	return dice[0] === dice[1];
}

export function createGame(playerCount: PlayerCount, rng?: () => number): GameState;
export function createGame(config: GameConfig, rng?: () => number): GameState;
export function createGame(
	source: PlayerCount | GameConfig,
	rng: () => number = Math.random,
): GameState {
	const config: GameConfig =
		typeof source === "number"
			? { players: DEFAULT_PLAYERS.slice(0, source), modifiers: DEFAULT_MODIFIERS }
			: source;
	const players: readonly PlayerState[] = config.players.map(
		(cfg, i): PlayerState => ({
			id: `p${i + 1}`,
			name: cfg.name,
			colorIndex: cfg.colorIndex,
			iconIndex: cfg.iconIndex,
			controller: cfg.controller,
			aiProfile: cfg.aiProfile,
			pos: EARTH_INDEX,
			credits: STARTING_CREDITS,
			inBlackHole: false,
			blackHoleTurns: 0,
			bankrupt: false,
			heldCards: [],
		}),
	);
	let state: GameState = {
		players,
		currentPlayerIndex: 0,
		dice: null,
		turnCount: 0,
		round: 1,
		ownership: {},
		pendingDebt: null,
		auction: null,
		winnerId: null,
		endReason: null,
		modifiers: config.modifiers,
		decks: initialDecks(rng),
	};
	if (config.modifiers.quickStart) state = dealQuickStart(state, rng);
	return state;
}

/** Quick Start: shuffle every buyable space and deal QUICK_START_DEALS to each seat in order. */
function dealQuickStart(state: GameState, rng: () => number): GameState {
	const pool = shuffle(BUYABLE_INDICES, rng);
	const ownership: Record<number, Ownership> = { ...state.ownership };
	let cursor = 0;
	for (const player of state.players) {
		for (let deal = 0; deal < QUICK_START_DEALS; deal += 1) {
			const index = pool[cursor];
			if (index === undefined) break; // unreachable: 20 buyable ≥ 4 players × 2 deals
			ownership[index] = { ownerId: player.id, outposts: 0, starbase: false, mortgaged: false };
			cursor += 1;
		}
	}
	return { ...state, ownership };
}

/**
 * Rent resolution after any move: a Hostile Takeover offer DEFERS rent until
 * the prompt resolves (seize pays the owner 2× base instead; decline charges
 * this rent). Shared by the roll pipeline and card-effect landings.
 */
function settleLanding(state: GameState, events: MoveEvent[]): GameState {
	if (takeoverOffer(state)) return state;
	return chargeRent(state, events);
}

/**
 * Roll (or accept injected dice) and resolve the active player's move.
 * While trapped in the Black Hole, doubles release + move; non-doubles count a
 * trapped turn with auto fuel-payment on the 3rd.
 */
export function rollDiceAndMove(state: GameState, dice: DiceRoll = randomDice()): TransitionResult {
	if (state.auction !== null) throw new Error("resolve the orbital auction before rolling");
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new Error("no active player");
	const events: MoveEvent[] = [{ type: "rolled", playerId: player.id, dice }];
	const next: GameState = { ...state, dice };

	if (player.inBlackHole) {
		if (isDoubles(dice)) {
			// Doubles escape: release, then move through the uniform pipeline.
			events.push({ type: "escaped", playerId: player.id, via: "doubles" });
			const released = withPlayer(next, player.id, { inBlackHole: false, blackHoleTurns: 0 });
			const releasedState: GameState = { ...next, players: released };
			const players = movePlayer(releasedState, player.id, player.pos, diceTotal(dice), events);
			return { state: settleLanding({ ...releasedState, players }, events), events };
		}
		const turns = player.blackHoleTurns + 1;
		if (turns >= BLACK_HOLE_RELEASE_TURNS) {
			// 3rd trapped turn: auto-pay fuel, release in place.
			const paid = Math.min(player.credits, FUEL_COST);
			events.push({ type: "fuel-paid", playerId: player.id, amount: paid });
			events.push({ type: "escaped", playerId: player.id, via: "auto" });
			const players = withPlayer(next, player.id, {
				inBlackHole: false,
				blackHoleTurns: 0,
				credits: player.credits - paid,
			});
			return { state: { ...next, players }, events };
		}
		const players = withPlayer(next, player.id, { blackHoleTurns: turns });
		return { state: { ...next, players }, events };
	}

	const players = movePlayer(next, player.id, player.pos, diceTotal(dice), events);
	return { state: settleLanding({ ...next, players }, events), events };
}

/** Pay fuel to escape the Black Hole in place. Ends the turn (no move). */
export function payFuel(state: GameState): TransitionResult {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new Error("no active player");
	if (!player.inBlackHole) throw new Error("player is not trapped");
	const paid = Math.min(player.credits, FUEL_COST);
	const events: MoveEvent[] = [
		{ type: "fuel-paid", playerId: player.id, amount: paid },
		{ type: "escaped", playerId: player.id, via: "fuel" },
	];
	const players = withPlayer(state, player.id, {
		inBlackHole: false,
		blackHoleTurns: 0,
		credits: player.credits - paid,
	});
	return { state: { ...state, players }, events };
}

/**
 * Advance the active-player cursor, skipping eliminated (bankrupt) players.
 * A completed round is counted when the cursor wraps past the last surviving
 * seat; with Turn Limit on, crossing TURN_LIMIT_ROUNDS ends the match by net
 * worth (game-over event + winnerId, exactly like an elimination win).
 */
export function endTurn(state: GameState): TransitionResult {
	if (state.auction !== null) {
		throw new Error("resolve the orbital auction before ending the turn");
	}
	const count = state.players.length;
	let next = state.currentPlayerIndex;
	for (let step = 1; step <= count; step += 1) {
		const candidate = (state.currentPlayerIndex + step) % count;
		if (!state.players[candidate]?.bankrupt) {
			next = candidate;
			break;
		}
	}
	const events: MoveEvent[] = [];
	// The cursor strictly decreasing means a full cycle of survivors completed.
	const round = next < state.currentPlayerIndex ? state.round + 1 : state.round;
	let settled: GameState = {
		...state,
		currentPlayerIndex: next,
		turnCount: state.turnCount + 1,
		round,
	};
	if (state.modifiers.turnLimit && settled.winnerId === null && round > TURN_LIMIT_ROUNDS) {
		settled = finishByTurnLimit(settled, events);
	}
	return { state: settled, events };
}

/** Turn Limit finish: highest net worth wins; ties go to the earliest seat. */
function finishByTurnLimit(state: GameState, events: MoveEvent[]): GameState {
	const contenders = state.players.filter((p) => !p.bankrupt);
	const [first] = contenders;
	if (!first) return state; // unreachable: a winner is declared before this point
	let best = first;
	for (const player of contenders.slice(1)) {
		if (netWorth(state, player.id) > netWorth(state, best.id)) best = player;
	}
	events.push({ type: "game-over", winnerId: best.id });
	return { ...state, winnerId: best.id, endReason: "turn-limit" };
}
