/**
 * Space Monopoly — headless movement engine. Pure TypeScript, synchronous,
 * immutable: every transition returns a new GameState; inputs are never
 * mutated. The view layer replays `RollOutcome.path` as choreography.
 *
 * ── Committed rule set (Milestone 1, docs/2-milestone-poc.md §3) ──────────
 * Movement:
 *  - Roll 2d6, advance clockwise: pos = (pos + total) % 28.
 *  - Passing OR landing on Earth (0) credits +200 CR exactly once per lap
 *    segment (raw pos + total >= 28).
 * Wormholes (resolved once per move — no chained warps):
 *  - Landing on 7 warps to 21. Landing on 21 warps to 7, passing Earth
 *    (21 + 14 >= 28) and crediting +200. A warp destination is never
 *    re-resolved: landing on 21 via the 7→21 warp does not warp again
 *    (and symmetrically for 7 via 21→7).
 * Black Hole (Event Horizon) — committed semantics:
 *  - Landing on 14 while free traps the ship: inBlackHole = true,
 *    blackHoleTurns = 0. The landing turn ends there.
 *  - On a trapped turn the player rolls instead of moving:
 *      • doubles → freed, moves by the roll total, landing resolves
 *        normally (re-trap is allowed on a fresh landing on 14);
 *      • otherwise blackHoleTurns += 1. When blackHoleTurns reaches
 *        MAX_BLACKHOLE_TURNS (3) the engine auto-pays FUEL_COST and frees
 *        the player, who then moves by the roll total (autoPaid = true).
 *        Before turn 3 the ship stays trapped (the roll is spent).
 *  - blackHoleTurns resets to 0 on any escape and never exceeds 3.
 *  - payFuel() is the manual burn-fuel seam (frees in place, no movement);
 *    M1 UI only exposes the roll path, M2+ may surface a paid-escape button.
 * Credits:
 *  - Fuel spend is clamped at 0 (documented two-way-door: with only fuel
 *    spend in M1, credits can approach but the clamp keeps the invariant).
 */
import {
	BOARD,
	EARTH_GRANT,
	FUEL_COST,
	MAX_BLACKHOLE_TURNS,
	START_CREDITS,
	wrapIndex,
} from "./board";
import {
	CORNER_INDICES,
	type DiceRng,
	type DiceRoll,
	type GameState,
	type Player,
	type RollOutcome,
	type ShipClass,
} from "./types";

export type { DiceRoll, GameState, Player, RollOutcome };

const SHIP_CLASSES: readonly ShipClass[] = ["vanguard", "cassini", "helios", "aegis"];
const SHIP_NAMES: readonly string[] = ["VANGUARD", "CASSINI", "HELIOS", "AEGIS"];
const SHIP_COLORS: readonly string[] = ["#4be1ff", "#4fe3a5", "#ffb84d", "#8f7bff"];

/** Roll 2d6 from the injected RNG (engine stays deterministic; callers own entropy). */
export function rollTwoDice(rng: DiceRng): DiceRoll {
	const die = (): number => Math.min(6, Math.max(1, Math.floor(rng() * 6) + 1));
	const a = die();
	const b = die();
	return { dice: [a, b], total: a + b, doubles: a === b };
}

/** Initialize 2–4 commanders at Earth with starting credits. */
export function createGame(playerCount: 2 | 3 | 4): GameState {
	// Runtime guard for untyped callers (JS boundary); the literal type makes
	// direct comparisons statically false, so widen through Number().
	const count = Number(playerCount);
	if (count !== 2 && count !== 3 && count !== 4) {
		throw new RangeError(`playerCount must be 2, 3 or 4 — got ${String(playerCount)}`);
	}
	const players: Player[] = [];
	for (let i = 0; i < playerCount; i += 1) {
		const ship = SHIP_CLASSES[i] ?? "vanguard";
		players.push({
			id: i,
			name: SHIP_NAMES[i] ?? `CMDR ${String(i + 1)}`,
			ship,
			color: SHIP_COLORS[i] ?? "#4be1ff",
			pos: CORNER_INDICES.earth,
			credits: START_CREDITS,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
	}
	return {
		players,
		currentPlayerIndex: 0,
		turnCount: 0,
		round: 1,
		lastRoll: null,
	};
}

/** The commander whose turn it is. */
export function activePlayer(state: GameState): Player {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new Error(`Invalid currentPlayerIndex ${state.currentPlayerIndex}`);
	return player;
}

function clonePlayers(players: readonly Player[]): Player[] {
	return players.map((p) => ({ ...p }));
}

/**
 * Manual fuel burn: frees the trapped active player in place (no movement).
 * Returns null when the player is not trapped or cannot afford the fuel.
 */
export function payFuel(state: GameState): GameState | null {
	const player = activePlayer(state);
	if (!player.inBlackHole || player.credits < FUEL_COST) return null;
	const players = clonePlayers(state.players);
	const target = players[state.currentPlayerIndex];
	if (!target) return null;
	target.inBlackHole = false;
	target.blackHoleTurns = 0;
	target.credits = Math.max(0, target.credits - FUEL_COST);
	return { ...state, players };
}

/**
 * Roll for the active player and settle the move. Returns the new state plus
 * the choreography replay input. Never mutates `state`.
 */
export function rollDiceAndMove(
	state: GameState,
	rng: DiceRng,
): { state: GameState; outcome: RollOutcome } {
	const roll = rollTwoDice(rng);
	const players = clonePlayers(state.players);
	const player = players[state.currentPlayerIndex];
	if (!player) throw new Error(`Invalid currentPlayerIndex ${state.currentPlayerIndex}`);

	const path: number[] = [];
	let warped = false;
	let warpFrom: number | null = null;
	let warpTo: number | null = null;
	let earthGrant = false;
	let trapped = false;
	let escapedDoubles = false;
	let fuelPaid: number | null = null;
	let autoPaid = false;

	const creditEarthGrant = (): void => {
		earthGrant = true;
		player.credits += EARTH_GRANT;
	};

	if (player.inBlackHole) {
		// ── Trapped turn: escape attempt instead of a normal move ──
		if (roll.doubles) {
			escapedDoubles = true;
			player.inBlackHole = false;
			player.blackHoleTurns = 0;
		} else {
			player.blackHoleTurns = Math.min(MAX_BLACKHOLE_TURNS, player.blackHoleTurns + 1);
			if (player.blackHoleTurns >= MAX_BLACKHOLE_TURNS) {
				// Auto-pay safety net on the third trapped turn.
				autoPaid = true;
				fuelPaid = FUEL_COST;
				player.credits = Math.max(0, player.credits - FUEL_COST);
				player.inBlackHole = false;
				player.blackHoleTurns = 0;
			} else {
				// Ship stays trapped; the roll is spent.
				return {
					state: { ...state, players, lastRoll: roll },
					outcome: {
						playerId: player.id,
						roll,
						path,
						warped,
						warpFrom,
						warpTo,
						earthGrant,
						trapped: true,
						escapedDoubles,
						fuelPaid,
						autoPaid,
						finalPos: player.pos,
					},
				};
			}
		}
		// Freed — fall through to normal movement with this roll.
	}

	// ── Normal clockwise movement ──
	const from = player.pos;
	const raw = from + roll.total;
	if (raw >= 28) creditEarthGrant();
	player.pos = wrapIndex(raw);
	for (let step = 1; step <= roll.total; step += 1) {
		path.push(wrapIndex(from + step));
	}

	// ── Landing resolution (once per move; warp destinations never re-warp) ──
	if (player.pos === CORNER_INDICES.wormholeAlpha) {
		warped = true;
		warpFrom = CORNER_INDICES.wormholeAlpha;
		warpTo = wrapIndex(CORNER_INDICES.wormholeAlpha + 14); // 7 → 21, no Earth pass
		player.pos = warpTo;
	} else if (player.pos === CORNER_INDICES.wormholeBeta) {
		warped = true;
		warpFrom = CORNER_INDICES.wormholeBeta;
		warpTo = wrapIndex(CORNER_INDICES.wormholeBeta + 14); // 21 → 7
		// 21 + 14 = 35 ≥ 28 — the Beta warp always passes Earth.
		creditEarthGrant();
		player.pos = warpTo;
	} else if (player.pos === CORNER_INDICES.blackHole) {
		// inBlackHole is provably false here: trapped players only reach this
		// branch after a successful escape (which clears the flag) or were never
		// trapped. Landing on 14 always traps.
		player.inBlackHole = true;
		player.blackHoleTurns = 0;
		trapped = true;
	}

	return {
		state: { ...state, players, lastRoll: roll },
		outcome: {
			playerId: player.id,
			roll,
			path,
			warped,
			warpFrom,
			warpTo,
			earthGrant,
			trapped,
			escapedDoubles,
			fuelPaid,
			autoPaid,
			finalPos: player.pos,
		},
	};
}

/** Advance to the next commander; wrap increments the round. Never mutates. */
export function endTurn(state: GameState): GameState {
	const count = state.players.length;
	const next = (state.currentPlayerIndex + 1) % count;
	return {
		...state,
		currentPlayerIndex: next,
		turnCount: state.turnCount + 1,
		round: next === 0 ? state.round + 1 : state.round,
	};
}

/** Board re-export convenience for the view layer (sector copy, prices). */
export { BOARD };
