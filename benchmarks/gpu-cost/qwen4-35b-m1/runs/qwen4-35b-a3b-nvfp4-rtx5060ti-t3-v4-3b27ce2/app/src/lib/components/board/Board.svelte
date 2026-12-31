<script lang="ts">
	import { BOARD } from "$lib/engine/board";
	import Tile from "./Tile.svelte";
	import TokenLayer from "./TokenLayer.svelte";

	let { class: className = "" }: { class?: string } = $props();
</script>

<!-- Adaptive perimeter: an 8×8 grid whose cells stretch with the viewport.
     Ring topology is invariant (corners stay at 0/7/14/21); only cell aspect
     and filled area adapt — geometry.ts is the single source of truth. -->
<div class="board {className}" data-board="perimeter">
	{#each BOARD as space (space.index)}
		<Tile {space} />
	{/each}
	<TokenLayer />
</div>

<style>
	.board {
		position: relative;
		display: grid;
		grid-template-columns: repeat(8, 1fr);
		grid-template-rows: repeat(8, 1fr);
		width: 100%;
		height: 100%;
		container-type: size;
		background:
			radial-gradient(120% 90% at 50% 42%, rgba(17, 27, 47, 0.55) 0%, rgba(6, 10, 19, 0.9) 78%),
			var(--background);
		border: 1px solid var(--border-strong);
		box-shadow:
			inset 0 0 0 1px rgba(6, 10, 19, 0.8),
			inset 0 0 42px rgba(6, 10, 19, 0.75),
			0 10px 34px rgba(0, 0, 0, 0.55);
	}
</style>