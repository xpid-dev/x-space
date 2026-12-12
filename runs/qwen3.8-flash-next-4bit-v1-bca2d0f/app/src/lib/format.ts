import { describeFlight, sectorAt, spaceAtWrapped } from "$lib/engine/board";
import { isDoubles } from "$lib/engine/game";
import type { Ship } from "$lib/engine/types";

/** Money as the HUD prints it: `432 CR`, always with its unit. */
export function formatCredits(credits: number): string {
	return `${credits.toLocaleString("en-US")} CR`;
}

/** Money squeezed into a marker tip or a rail row: `432`, negatives keep the sign. */
export function formatShort(credits: number): string {
	return String(credits);
}

/** The board place a crew is standing on right now, sector label included. */
export function locationName(ship: Ship): string {
	return `${spaceAtWrapped(ship.position).name} (Sector ${sectorAt(ship.position)})`;
}

/**
 * What the die just did, in one line: `Rolled 12 (6+6) on doubles and reached
 * Whirlpool (Sector D4 → D4).` The same words are quoted by the board tip, the
 * command deck and the live region, so a shared screen cannot disagree with
 * itself about money or distance.
 */
export function describeRoll(ship: Ship, die1: number, die2: number): string {
	const total = die1 + die2;
	const doubled = isDoubles({ die1, die2, faces: 6 }) ? " on doubles" : "";
	const from = sectorAt(ship.path?.start ?? ship.position);
	const to = sectorAt(ship.path?.position ?? ship.position);

	return `Rolled ${total} (${die1}+${die2})${doubled} and reached ${locationName(ship)} (Sector ${from} → ${to}).`;
}

/**
 * The one sentence a hotseat screen has to repeat after every roll: how far the
 * active crew travelled, which sectors it crossed, and whether it still holds
 * the die.
 */
export function flightCopy(ship: Ship): string {
	if (ship.path === null) {
		return ship.escapedThisTurn
			? `${ship.id} burned fuel to slip out of the Event Horizon and is still flying.`
			: `${ship.id} is up at ${locationName(ship)}.`;
	}

	return `${describeFlight(ship.path)} ${ship.id} still has the die.`;
}
