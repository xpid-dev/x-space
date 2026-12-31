<script lang="ts">
	/**
	 * Adaptive perimeter board: CSS grid ring (geometry from the pure module),
	 * 28 sector tiles, the fleet overlay, and the reserved center void where
	 * the Command Deck docks on wide layouts. Never overlaps tiles.
	 */
	import type { Snippet } from 'svelte';

	import { BOARD } from '$lib/engine/board';
	import type { Player } from '$lib/engine/types';

	import FleetLayer from './FleetLayer.svelte';
	import Tile from './Tile.svelte';
	import type { GridCell, GridSpec } from './geometry';

	let {
		spec,
		cells,
		players,
		visualTiles,
		hopModes,
		warpStates,
		trappedVisual,
		hopMs,
		warpStreak,
		shockwave,
		fx,
		docked = false,
		children,
	}: {
		spec: GridSpec;
		cells: readonly GridCell[];
		players: readonly Player[];
		visualTiles: Record<number, number>;
		hopModes: Record<number, 'hop' | 'snap'>;
		warpStates: Record<number, 'idle' | 'enter' | 'exit'>;
		trappedVisual: Record<number, boolean>;
		hopMs: number;
		warpStreak: { from: number; to: number; key: number } | null;
		shockwave: { tile: number; key: number } | null;
		fx: { earth: number; capture: number; portal: number; portalTile: number | null };
		docked?: boolean;
		children?: Snippet;
	} = $props();

	const occupiedTiles = $derived.by(() => {
		const occupied: Record<number, true> = {};
		for (const player of players) {
			// Visual tile only — never the settled engine position (QA-1): the
			// occupancy glow must track the flying token, not its destination.
			const tile = visualTiles[player.id];
			if (tile !== undefined) {
				occupied[tile] = true;
			}
		}
		return occupied;
	});
</script>

<div class="board-root" data-grid={`${spec.cols}x${spec.rows}`}>
	<div
		class="board-grid"
		style:grid-template-columns={`repeat(${spec.cols}, minmax(0, 1fr))`}
		style:grid-template-rows={`repeat(${spec.rows}, minmax(0, 1fr))`}
	>
		{#each BOARD as space (space.index)}
			{@const cell = cells[space.index]}
			{#if cell}
				<Tile
					{space}
					{cell}
					occupied={occupiedTiles[space.index] === true}
					earthFxKey={fx.earth}
					captureFxKey={fx.capture}
					portalFxKey={fx.portalTile === space.index ? fx.portal : 0}
				/>
			{/if}
		{/each}
	</div>

	<div
		class="board-void"
		style:left={`${100 / spec.cols}%`}
		style:top={`${100 / spec.rows}%`}
		style:width={`${(100 * (spec.cols - 2)) / spec.cols}%`}
		style:height={`${(100 * (spec.rows - 2)) / spec.rows}%`}
	>
		{#if !docked}
			<div class="void-glow" aria-hidden="true"></div>
		{/if}
		<div class="void-content">
			{@render children?.()}
		</div>
	</div>

	<FleetLayer
		{players}
		{visualTiles}
		{hopModes}
		{warpStates}
		{trappedVisual}
		{cells}
		{spec}
		{hopMs}
		{warpStreak}
		{shockwave}
	/>
</div>

<style>
	.board-root {
		position: relative;
		width: 100%;
		height: 100%;
		border-radius: 10px;
		background:
			radial-gradient(120% 90% at 50% 42%, rgba(75, 225, 255, 0.05), rgba(6, 10, 19, 0) 55%),
			var(--background);
		border: 1px solid var(--border-strong);
		box-shadow:
			inset 0 1px 0 rgba(233, 238, 251, 0.06),
			0 18px 50px rgba(0, 0, 0, 0.55);
	}

	.board-grid {
		position: absolute;
		inset: 0;
		display: grid;
		border-radius: 10px;
		overflow: hidden;
	}

	.board-void {
		position: absolute;
		pointer-events: none;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 2%;
	}

	.void-glow {
		position: absolute;
		inset: 6%;
		border-radius: 12px;
		background:
			radial-gradient(80% 70% at 50% 30%, rgba(75, 225, 255, 0.06), rgba(10, 16, 29, 0) 70%),
			linear-gradient(180deg, rgba(17, 27, 47, 0.55), rgba(10, 16, 29, 0.75));
		border: 1px solid color-mix(in srgb, var(--border-strong) 70%, transparent);
	}

	.void-content {
		position: relative;
		width: 100%;
		height: 100%;
		pointer-events: auto;
		display: flex;
		align-items: stretch;
		justify-content: center;
		min-height: 0;
	}
</style>