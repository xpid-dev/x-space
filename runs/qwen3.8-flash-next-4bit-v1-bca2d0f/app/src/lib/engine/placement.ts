/**
 * Marker placement maths (the last pure helper before the UI).
 *
 * `tokenSlots` answers "which ship markers sit on which space, and in which of
 * that space's four sub-grid slots?". It lives beside the board data so the UI
 * and the future animation layer share one placement contract: Milestone 5
 * replays `path.hop` cell-by-cell instead of teleporting ships.
 */

import type { GameState, Occupant, OccupantSlot, OccupantSlotIndex } from "./types";

/** How many markers one space can hold (its 2×2 token sub-grid). */
export const TOKEN_SLOTS = [0, 1, 2, 3] as const;

/** Next free slot on a space. Beyond four markers a slot is shared, not hidden. */
function nextSlot(used: number): OccupantSlotIndex {
	return (used < TOKEN_SLOTS.length ? used : 3) as OccupantSlotIndex;
}

/**
 * Every marker that has to be painted, grouped by space and in paint order.
 * Recomputed from state on every render, which is what keeps four ships on one
 * space from stacking into one blob (and lets the ship layer tween a marker
 * between two frames instead of teleporting it).
 */
export function tokenSlots(state: GameState): readonly OccupantSlot[] {
	const painted = new Map<number, Occupant[]>();
	const activeId = state.players[state.currentPlayerIndex]?.id;

	const paint = (index: number, marker: Omit<Occupant, "slot">) => {
		const list = painted.get(index) ?? [];
		list.push({ ...marker, slot: nextSlot(list.length) });
		painted.set(index, list);
	};

	// Pass 1: one marker per ship, on (or flying over) the space it is heading
	// to. A ship that has already rolled this turn keeps its parked slot.
	for (const ship of state.players) {
		if (ship.bankrupt) continue;
		paint(ship.position, {
			index: ship.position,
			playerId: ship.id,
			label: ship.id,
			hue: ship.hue,
			shipClass: ship.shipClass,
			kind: ship.id === activeId ? "active" : "queued",
		});
	}

	// Pass 2: one faded marker per *travelling* ship, on the space it lifted
	// from, so the eye can still read where a ship was during the flight.
	for (const ship of state.players) {
		const path = ship.path;
		if (ship.bankrupt || path === null || path.start === path.position) continue;
		paint(path.start, {
			index: path.start,
			playerId: ship.id,
			label: ship.id,
			hue: ship.hue,
			shipClass: ship.shipClass,
			kind: "ghost",
		});
	}

	return [...painted.entries()].map(([index, occupants]) => ({ index, occupants }));
}

/** The same placement data as a lookup, keyed by space index. */
export function tokenSlotsMap(state: GameState): Map<number, readonly Occupant[]> {
	return new Map(tokenSlots(state).map((slot) => [slot.index, slot.occupants]));
}
