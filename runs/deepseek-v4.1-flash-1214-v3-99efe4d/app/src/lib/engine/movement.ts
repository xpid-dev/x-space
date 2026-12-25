import {
	BLACK_HOLE_INDEX,
	BOARD_SIZE,
	EARTH_INDEX,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
} from "./board";
import type { BlackHoleEscape, MoveResult, Player, WarpResult } from "./types";

export const EARTH_GRANT = 200;

interface LandingOutcome {
	to: number;
	steps: number[];
	warp?: WarpResult;
	earthGrants: number;
	trappedByBlackHole: boolean;
}

/**
 * Walks the raw ring path from `from` by `steps` spaces, then resolves the single
 * post-move landing effect (wormhole warp, Earth grant, Black Hole trap).
 */
function resolveLanding(from: number, steps: number): LandingOutcome {
	const visited: number[] = [];
	for (let step = 1; step <= steps; step += 1) {
		visited.push((from + step) % BOARD_SIZE);
	}
	const landing = visited[visited.length - 1] ?? from;
	let earthGrants = visited.filter((space) => space === EARTH_INDEX).length;
	let to = landing;
	let warp: WarpResult | undefined;

	if (landing === WORMHOLE_ALPHA_INDEX) {
		to = WORMHOLE_BETA_INDEX;
		warp = { from: WORMHOLE_ALPHA_INDEX, to: WORMHOLE_BETA_INDEX };
	} else if (landing === WORMHOLE_BETA_INDEX) {
		to = WORMHOLE_ALPHA_INDEX;
		warp = { from: WORMHOLE_BETA_INDEX, to: WORMHOLE_ALPHA_INDEX };
		earthGrants += 1;
	}

	return {
		to,
		steps: visited,
		warp,
		earthGrants,
		trappedByBlackHole: landing === BLACK_HOLE_INDEX,
	};
}

export interface MoveApplication {
	player: Player;
	move: MoveResult;
}

export function applyMovement(
	player: Player,
	steps: number,
	escapedBlackHole?: BlackHoleEscape,
): MoveApplication {
	const outcome = resolveLanding(player.position, steps);
	const isTrapped = outcome.trappedByBlackHole;
	const updated: Player = {
		...player,
		position: outcome.to,
		credits: player.credits + outcome.earthGrants * EARTH_GRANT,
		inBlackHole: isTrapped,
		blackHoleTurns: isTrapped ? 0 : player.inBlackHole ? 0 : player.blackHoleTurns,
	};
	const move: MoveResult = {
		playerId: player.id,
		from: player.position,
		to: outcome.to,
		steps: outcome.steps,
		...(outcome.warp ? { warp: outcome.warp } : {}),
		earthGrants: outcome.earthGrants,
		trappedByBlackHole: outcome.trappedByBlackHole,
		...(escapedBlackHole ? { escapedBlackHole } : {}),
	};
	return { player: updated, move };
}

/** Direct one-hop relocation used by card effects (no Earth grant, no warp). */
export function applyDirectMove(player: Player, to: number, trapped = false): MoveApplication {
	const updated: Player = {
		...player,
		position: to,
		inBlackHole: trapped,
		blackHoleTurns: 0,
	};
	const move: MoveResult = {
		playerId: player.id,
		from: player.position,
		to,
		steps: [to],
		earthGrants: 0,
		trappedByBlackHole: trapped,
	};
	return { player: updated, move };
}
