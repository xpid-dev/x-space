import {
	BLACK_HOLE_INDEX,
	BOARD_SIZE,
	EARTH_GRANT,
	EARTH_INDEX,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
	WORMHOLE_DISTANCE,
} from "./rules";
import type { Dice, Player } from "./types";

export function diceTotal(dice: Dice): number {
	return dice.reduce((total, die) => total + die, 0);
}

export function moveBy(player: Player, distance: number): Player {
	if (!Number.isInteger(distance) || distance < 0) {
		throw new RangeError("Movement distance must be a non-negative integer");
	}
	const absolutePosition = player.position + distance;
	return {
		...player,
		position: absolutePosition % BOARD_SIZE,
		credits: player.credits + Math.floor(absolutePosition / BOARD_SIZE) * EARTH_GRANT,
	};
}

export function movementDistance(player: Player, target: number): number {
	if (!Number.isInteger(target) || target < 0 || target >= BOARD_SIZE) {
		throw new RangeError("Movement destination is outside the board");
	}
	return (target - player.position + BOARD_SIZE) % BOARD_SIZE;
}

export function moveTo(player: Player, target: number): Player {
	const distance = movementDistance(player, target);
	const moved = moveBy(player, distance);
	if (target === EARTH_INDEX && distance === 0) {
		return { ...moved, credits: moved.credits + EARTH_GRANT };
	}
	return moved;
}

export interface MovementStep {
	readonly from: number;
	readonly to: number;
	readonly earthGrant: number;
}

export interface MovementTrace {
	readonly player: Player;
	readonly steps: readonly MovementStep[];
	readonly earthGrant: number;
}

export function traceMoveBy(player: Player, distance: number): MovementTrace {
	if (!Number.isInteger(distance) || distance < 0) {
		throw new RangeError("Movement distance must be a non-negative integer");
	}
	let current = player;
	let earthGrant = 0;
	const steps: MovementStep[] = [];
	for (let step = 0; step < distance; step += 1) {
		const previous = current;
		current = moveBy(current, 1);
		const grant = current.credits - previous.credits;
		earthGrant += grant;
		steps.push({ from: previous.position, to: current.position, earthGrant: grant });
	}
	return { player: current, steps, earthGrant };
}

export function traceMoveTo(player: Player, target: number): MovementTrace {
	const distance = movementDistance(player, target);
	const trace = traceMoveBy(player, distance);
	if (target !== EARTH_INDEX || distance !== 0) return trace;
	return {
		player: { ...trace.player, credits: trace.player.credits + EARTH_GRANT },
		steps: trace.steps,
		earthGrant: trace.earthGrant + EARTH_GRANT,
	};
}

export function settleLanding(player: Player): Player {
	if (player.position === BLACK_HOLE_INDEX) {
		return { ...player, inBlackHole: true, blackHoleTurns: 0 };
	}
	return { ...player, inBlackHole: false, blackHoleTurns: 0 };
}

export interface LandingTrace {
	readonly player: Player;
	readonly wormhole: { readonly from: number; readonly to: number } | null;
	readonly earthGrant: number;
}

export function traceLanding(player: Player): LandingTrace {
	if (player.position === WORMHOLE_ALPHA_INDEX || player.position === WORMHOLE_BETA_INDEX) {
		const from = player.position;
		const moved = moveBy(player, WORMHOLE_DISTANCE);
		return {
			player: settleLanding(moved),
			wormhole: { from, to: moved.position },
			earthGrant: moved.credits - player.credits,
		};
	}
	return { player: settleLanding(player), wormhole: null, earthGrant: 0 };
}

export function resolveLanding(player: Player): Player {
	return traceLanding(player).player;
}
