<script lang="ts">
	import type { Snippet } from "svelte";
	import type { BoardSpace, GameState } from "$lib/engine/types";
	import { ringXY } from "./ring";
	import Tile, { type DockedToken } from "./Tile.svelte";

	let {
		spaces,
		game,
		displayPositions,
		colors,
		children,
	}: {
		spaces: readonly BoardSpace[];
		game: GameState;
		displayPositions: Record<number, number>;
		colors: readonly string[];
		children: Snippet;
	} = $props();

	// Clockwise ring on an 8×8 cell grid (see ring.ts): bottom-right (0) →
	// left → top → right. Corners land at indices 0, 7, 14, 21 for every
	// viewport; cells stretch to fill the viewport, never letterboxed.
	function tokensFor(index: number): DockedToken[] {
		return game.players
			.filter((p) => displayPositions[p.id] === index)
			.sort((a, b) => a.id - b.id)
			.map((p) => ({ playerId: p.id, hull: p.hull, color: colors[p.id] ?? "#4be1ff", active: game.currentPlayerIndex === p.id }));
	}
</script>

<div class="grid h-full w-full grid-cols-8 grid-rows-8 gap-1 sm:gap-1.5" role="group" aria-label="28-space orbital ring">
	{#each spaces as space (space.index)}
		{@const { x, y } = ringXY(space.index)}
		<Tile {space} tokens={tokensFor(space.index)} {x} {y} />
	{/each}
	<div class="min-h-0 min-w-0" style="grid-column:2 / 8;grid-row:2 / 8">
		{@render children()}
	</div>
</div>
