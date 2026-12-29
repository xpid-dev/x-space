import { findPlayer, withPlayer } from "./players";
import { BOARD_SIZE, type GameState, type MoveEvent, type PlayerState } from "./types";

/**
 * Pure movement core shared by the roll pipeline (game.ts) and card effects
 * (cards.ts): forward travel with the Earth payout, and single-shot landing
 * resolution (wormhole warp / Black Hole trap). Warps never chain: a warp
 * destination is final even if it is another corner.
 *
 * Dependency direction (acyclic): types ← board ← players ← movement ←
 * {economy, cards} ← game.
 */

export const EARTH_INDEX = 0;
export const WORMHOLE_ALPHA_INDEX = 7;
export const BLACK_HOLE_INDEX = 14;
export const WORMHOLE_BETA_INDEX = 21;
/** Wormholes teleport forward exactly half the board. */
export const WARP_DISTANCE = BOARD_SIZE / 2;
/** Mission Grant collected when passing or landing on Earth. */
export const EARTH_PAYOUT = 200;

/** Apply the Earth payout for passing/landing on space 0 during a forward move. */
export function advanceWithPayout(
	state: GameState,
	playerId: string,
	from: number,
	steps: number,
	events: MoveEvent[],
): PlayerState {
	const player = findPlayer(state, playerId);
	const raw = from + steps;
	const pos = ((raw % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
	events.push({ type: "moved", playerId, from, to: pos });
	if (raw >= BOARD_SIZE) {
		events.push({ type: "earth-grant", playerId, amount: EARTH_PAYOUT });
		return { ...player, pos, credits: player.credits + EARTH_PAYOUT };
	}
	return { ...player, pos };
}

/**
 * Resolve landing on a special space (warp / trap). Returns the updated player.
 * Teleport-style card moves reuse this so a Gravity Surge traps and an Unstable
 * Rift warps exactly like a dice landing — but resolution runs once (no chains).
 */
export function resolveLanding(
	playerId: string,
	landed: PlayerState,
	events: MoveEvent[],
): PlayerState {
	let result = landed;
	if (landed.pos === WORMHOLE_ALPHA_INDEX) {
		// 7 → 21: forward 14, no Earth wrap (7 + 14 = 21 < 28).
		const to = (WORMHOLE_ALPHA_INDEX + WARP_DISTANCE) % BOARD_SIZE;
		events.push({ type: "warped", playerId, from: WORMHOLE_ALPHA_INDEX, to });
		result = { ...result, pos: to };
	} else if (landed.pos === WORMHOLE_BETA_INDEX) {
		// 21 → 7: forward 14 passes Earth (21 + 14 = 35 ≥ 28) → +200 grant.
		const raw = WORMHOLE_BETA_INDEX + WARP_DISTANCE;
		const to = raw % BOARD_SIZE;
		events.push({ type: "warped", playerId, from: WORMHOLE_BETA_INDEX, to });
		events.push({ type: "earth-grant", playerId, amount: EARTH_PAYOUT });
		result = { ...result, pos: to, credits: result.credits + EARTH_PAYOUT };
	} else if (landed.pos === BLACK_HOLE_INDEX) {
		events.push({ type: "trapped", playerId });
		result = { ...result, inBlackHole: true, blackHoleTurns: 0 };
	}
	return result;
}

/** Forward move + payout + landing resolution; returns the updated player list. */
export function movePlayer(
	state: GameState,
	playerId: string,
	from: number,
	steps: number,
	events: MoveEvent[],
): readonly PlayerState[] {
	const moved = advanceWithPayout(state, playerId, from, steps, events);
	const settled = resolveLanding(playerId, moved, events);
	return withPlayer(state, playerId, {
		pos: settled.pos,
		credits: settled.credits,
		inBlackHole: settled.inBlackHole,
		blackHoleTurns: settled.blackHoleTurns,
	});
}
