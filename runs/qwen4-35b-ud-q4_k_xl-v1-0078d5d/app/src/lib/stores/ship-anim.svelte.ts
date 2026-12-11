/**
 * Transient UI state shared between the ship animation layer and the board
 * tiles: while a ship is mid-flight in Enhanced Visuals, its resting tile
 * hides the static token so the animated ship reads as the real position.
 * Never persisted; reset on every animation end, cancel or unmount.
 */

let flying = $state<number | null>(null);

/** Id of the player whose ship is currently animating, or null. */
export function animatingPlayer(): number | null {
	return flying;
}

/** Mark a player's ship as mid-flight (or clear with null). */
export function setAnimatingPlayer(id: number | null): void {
	flying = id;
}
