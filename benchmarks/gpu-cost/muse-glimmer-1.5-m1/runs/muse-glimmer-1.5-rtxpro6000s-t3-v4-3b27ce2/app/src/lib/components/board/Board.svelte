<script lang="ts">
	import type { Snippet } from "svelte";
	import { BOARD } from "$lib/engine/board";
	import type { Player } from "$lib/engine/types";
	import Tile from "./Tile.svelte";

	let {
		players,
		positions,
		activePlayerId,
		fx = null,
		settled = true,
		hud,
	}: {
		players: Player[];
		/** Displayed position per player id (choreography override; defaults to engine state). */
		positions: Record<number, number>;
		activePlayerId: number;
		fx?: { tile: number; kind: "warp" | "capture" | "earth" } | null;
		settled?: boolean;
		hud: Snippet;
	} = $props();

	function gridPos(index: number): { col: number; row: number } {
		if (index <= 7) return { col: 8 - index, row: 8 };
		if (index <= 14) return { col: 1, row: 15 - index };
		if (index <= 21) return { col: index - 13, row: 1 };
		return { col: 8, row: index - 20 };
	}

	const tokensByTile = $derived.by(() => {
		const map: Record<number, Player[]> = {};
		for (const p of players) {
			const tile = positions[p.id] ?? p.position;
			const list = map[tile] ?? [];
			list.push(p);
			map[tile] = list;
		}
		return map;
	});
</script>

<div class="board" data-testid="board" data-settled={String(settled)} role="group" aria-label="Star chart board">
	{#each BOARD as space (space.index)}
		{@const pos = gridPos(space.index)}
		<div style="grid-column: {pos.col}; grid-row: {pos.row};">
			<Tile
				{space}
				rail={pos.col === 1 || pos.col === 8}
				tokens={tokensByTile[space.index] ?? []}
				active={(tokensByTile[space.index] ?? []).some((p) => p.id === activePlayerId)}
				fx={fx?.tile === space.index ? fx.kind : null}
			/>
		</div>
	{/each}
	<div class="hud-slot">
		{@render hud()}
	</div>
</div>

<style>
	.board {
		display: grid;
		grid-template-columns: repeat(8, 1fr);
		grid-template-rows: repeat(8, 1fr);
		gap: 4px;
		width: 100%;
		height: 100%;
		min-height: 0;
	}
	.board > div:not(.hud-slot) {
		min-width: 0;
		min-height: 0;
	}
	.board :global(.tile) {
		width: 100%;
		height: 100%;
	}
	.hud-slot {
		grid-column: 2 / 8;
		grid-row: 2 / 8;
		min-width: 0;
		min-height: 0;
		display: flex;
	}
	.hud-slot :global(> *) {
		flex: 1;
		min-height: 0;
	}
	@media (max-width: 640px) {
		/* Widen the side rails: the longest names (TRANSMISSION, TRIANGULUM)
			live only in columns 1 and 8. Rows stay uniform: top/bottom rows
			also hold narrow 1fr properties (Mercury, Venus, ...) that need
			the same name + price height as the side rows. */
		.board {
			grid-template-columns: 1.35fr repeat(6, 1fr) 1.35fr;
			gap: 2px;
		}
	}
</style>
