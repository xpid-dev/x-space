<script lang="ts">
	import type { Snippet } from "svelte";
	import { BOARD } from "$lib/engine/board";
	import type { PlayerState } from "$lib/engine/types";
	import { graphics } from "$lib/stores/graphics.svelte";
	import { game } from "$lib/stores/game.svelte";
	import SpaceBackdrop from "./SpaceBackdrop.svelte";
	import Tile from "./Tile.svelte";
	import TokenLayer from "./TokenLayer.svelte";

	let { hud }: { hud: Snippet } = $props();

	function ownerOf(spaceIndex: number): PlayerState | undefined {
		const own = game.state?.ownership[spaceIndex];
		if (!own) return undefined;
		return game.state?.players.find((p) => p.id === own.ownerId);
	}
</script>

<div class="board-root">
	{#if graphics.enhanced}
		<SpaceBackdrop />
	{/if}
	<div class="board-grid">
		{#each BOARD as space (space.index)}
			<Tile
				{space}
				ownership={game.state?.ownership[space.index]}
				owner={ownerOf(space.index)}
			/>
		{/each}
		{@render hud()}
	</div>
	<TokenLayer />
</div>
