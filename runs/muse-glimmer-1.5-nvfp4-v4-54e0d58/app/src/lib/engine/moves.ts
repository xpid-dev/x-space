import { BOARD_SIZE, EARTH_PAYOUT, WORMHOLE_WARP } from "./board";
import type { Player } from "./types";

/** Warp at most once: Alpha (7) -> Beta (21) for free, Beta (21) -> Alpha (7) via Earth (+200). */
export function applyWarp(
	position: number,
	credits: number,
): { position: number; credits: number } {
	if (position === 7) return { position: (position + WORMHOLE_WARP) % BOARD_SIZE, credits };
	if (position === 21) {
		return {
			position: (position + WORMHOLE_WARP) % BOARD_SIZE,
			credits: credits + EARTH_PAYOUT,
		};
	}
	return { position, credits };
}

function settle(player: Player, position: number, credits: number): Player {
	const trapped = position === 14;
	return {
		...player,
		position,
		credits,
		inBlackHole: trapped,
		blackHoleTurns: trapped ? 0 : player.blackHoleTurns,
	};
}

/** Dice movement: wrap pays the Earth grant, then a single warp applies. */
export function moveByDice(player: Player, roll: number): Player {
	const raw = player.position + roll;
	const credits = player.credits + (raw >= BOARD_SIZE ? EARTH_PAYOUT : 0);
	const warped = applyWarp(raw % BOARD_SIZE, credits);
	return settle(player, warped.position, warped.credits);
}

/**
 * Card teleport (move-to): jumps directly to `index`. Never pays the Earth
 * grant — a jump is not forward travel wrapping past space 0 — but warps
 * once if the destination is a wormhole. Landing on 14 traps.
 */
export function moveToPosition(player: Player, index: number): Player {
	const warped = applyWarp(index, player.credits);
	return settle(player, warped.position, warped.credits);
}

/**
 * Card movement forward by `steps`: pays the Earth grant only when the
 * travel itself wraps past space 0, then warps once. Landing on 14 traps.
 */
export function moveForward(player: Player, steps: number): Player {
	const raw = player.position + steps;
	const warped = applyWarp(
		raw % BOARD_SIZE,
		player.credits + (raw >= BOARD_SIZE ? EARTH_PAYOUT : 0),
	);
	return settle(player, warped.position, warped.credits);
}

/** Backward moves never pay and never warp. Landing on 14 traps. */
export function moveBackward(player: Player, steps: number): Player {
	const target = (((player.position - steps) % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
	return settle(player, target, player.credits);
}

export function sendToBlackHole(player: Player): Player {
	return settle(player, 14, player.credits);
}
