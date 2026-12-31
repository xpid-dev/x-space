<script lang="ts">
	import type { Snippet } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import { BOARD } from '$lib/engine/board';
	import { choreography } from '$lib/stores/choreography.svelte';
	import { gameStore } from '$lib/stores/game.svelte';
	import type { BoardGeometry } from './geometry';
	import Tile, { type DockedShip } from './Tile.svelte';
	import WarpStreak from './WarpStreak.svelte';

	let {
		geometry,
		compact = false,
		tileWidth = 0,
		tileHeight = 0,
		deck,
	}: {
		geometry: BoardGeometry;
		compact?: boolean;
		tileWidth?: number;
		tileHeight?: number;
		deck?: Snippet;
	} = $props();

	let boardRoot = $state<HTMLElement | null>(null);

	/**
	 * Visual tile per player. Priority: warp (hidden mid-streak) → flight hop →
	 * stage anchor (pre-roll / arrival hold, keeps the token off the settled pos
	 * until its beat plays) → settled pos.
	 */
	const visualPos = $derived.by(() => {
		const game = gameStore.game;
		const flight = choreography.flight;
		const warp = choreography.warp;
		const stage = choreography.stage;
		const map = new SvelteMap<number, number>();
		if (!game) return map;
		for (const player of game.players) {
			if (warp !== null && warp.player === player.id) {
				map.set(player.id, -1);
				continue;
			}
			if (flight !== null && flight.player === player.id) {
				map.set(player.id, flight.path[flight.step] ?? player.pos);
				continue;
			}
			if (stage !== null && stage.player === player.id) {
				map.set(player.id, stage.pos);
				continue;
			}
			map.set(player.id, player.pos);
		}
		return map;
	});

	const shipsByTile = $derived.by(() => {
		const game = gameStore.game;
		const byTile = new SvelteMap<number, DockedShip[]>();
		if (!game) return byTile;
		const activeId = game.players[game.currentPlayerIndex]?.id;
		for (const player of game.players) {
			const tile = visualPos.get(player.id) ?? player.pos;
			if (tile < 0) continue;
			const list = byTile.get(tile) ?? [];
			list.push({
				player,
				slot: player.id,
				active: activeId === player.id,
				hopping: choreography.flight?.player === player.id,
			});
			byTile.set(tile, list);
		}
		return byTile;
	});

	const voidStyle = $derived.by(() => {
		const { cols, rows } = geometry;
		return [
			`top: ${(100 / rows).toFixed(4)}%`,
			`left: ${(100 / cols).toFixed(4)}%`,
			`width: ${(((cols - 2) / cols) * 100).toFixed(4)}%`,
			`height: ${(((rows - 2) / rows) * 100).toFixed(4)}%`,
		].join('; ');
	});

	const motionVars = $derived.by(() => {
		const timings = choreography.timings;
		return [
			`--hop-ms: ${timings.hop}ms`,
			`--warp-ms: ${timings.warp}ms`,
			`--tumble-ms: ${timings.tumble}ms`,
			`--tile-w: ${tileWidth.toFixed(2)}px`,
			`--tile-h: ${tileHeight.toFixed(2)}px`,
		].join('; ');
	});
</script>

<div
	bind:this={boardRoot}
	class="board"
	data-testid="board"
	data-animating={choreography.animating ? 'true' : 'false'}
	style={`--cols: ${geometry.cols}; --rows: ${geometry.rows}; ${motionVars}`}
	role="group"
	aria-label="Tactical star chart — 28 sector ring"
>
	{#each BOARD as space (space.index)}
		{@const cell = geometry.cellOf(space.index)}
		<Tile
			{space}
			ships={shipsByTile.get(space.index) ?? []}
			{compact}
			style={`grid-row: ${cell.row}; grid-column: ${cell.col};`}
		/>
	{/each}
	{#if deck}
		<div class="void-slot" style={voidStyle}>
			{@render deck()}
		</div>
	{/if}
	<WarpStreak boardEl={boardRoot} />
</div>