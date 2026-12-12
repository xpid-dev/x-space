/**
 * Shared travel-animation state for the enhanced visuals layer.
 *
 * EffectsLayer writes the id of the player currently stepping across the
 * board; +page.svelte reads it onto the board's `data-moving-player`
 * attribute so every tile can fade out its on-tile token while the synthetic
 * travel token glides along the perimeter.
 */

export const animationStore = $state({
	movingPlayerId: null as number | null,
});

export function setMovingPlayer(id: number | null): void {
	animationStore.movingPlayerId = id;
}
