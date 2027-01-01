<script lang="ts">
	import type { Snippet } from 'svelte';
	import { BOARD } from '$lib/engine/board.js';
	import type { GameState } from '$lib/engine/types.js';
	import Tile, { type Occupant } from './Tile.svelte';

	let {
		game,
		displayPositions,
		center,
	}: { game: GameState; displayPositions: number[]; center: Snippet } = $props();

	// Perimeter geometry: any a×b with a+b=16 has perimeter 28. Wide screens use
	// 10×6, portrait (tablet/phone) uses 6×10 — the deck always lives in the
	// reserved interior, never below the board.
	let wide = $state(false);
	$effect(() => {
		const mq = window.matchMedia('(min-aspect-ratio: 1.15)');
		const update = () => {
			wide = mq.matches;
		};
		update();
		mq.addEventListener('change', update);
		return () => mq.removeEventListener('change', update);
	});
	const cols = $derived(wide ? 10 : 6);
	const rows = $derived(wide ? 6 : 10);

	/** Clockwise perimeter: bottom right→left, up the left, right along the top, down the right. */
	function cellFor(index: number, c: number, r: number): { col: number; row: number } {
		const cells: { col: number; row: number }[] = [];
		for (let col = c; col >= 1; col--) cells.push({ col, row: r });
		for (let row = r - 1; row >= 1; row--) cells.push({ col: 1, row });
		for (let col = 2; col <= c; col++) cells.push({ col, row: 1 });
		for (let row = 2; row <= r - 1; row++) cells.push({ col: c, row });
		return cells[index] ?? { col: 1, row: 1 };
	}

	function occupantsFor(spaceIndex: number): Occupant[] {
		const result: Occupant[] = [];
		game.players.forEach((player, i) => {
			if (displayPositions[i] === spaceIndex) result.push({ player });
		});
		return result;
	}
	const activePlayer = $derived(game.players[game.currentPlayerIndex]);
</script>

<div
	class="grid h-full w-full gap-1 p-1"
	style="grid-template-columns: repeat({cols}, minmax(0, 1fr)); grid-template-rows: repeat({rows}, minmax(0, 1fr));"
>
	{#each BOARD as space (space.index)}
		{@const cell = cellFor(space.index, cols, rows)}
		<div class="min-h-0 min-w-0" style="grid-column: {cell.col}; grid-row: {cell.row};">
			<Tile {space} occupants={occupantsFor(space.index)} activePlayerId={activePlayer?.id ?? null} />
		</div>
	{/each}
	<div
		class="min-h-0 min-w-0"
		style="grid-column: 2 / {cols}; grid-row: 2 / {rows};"
	>
		{@render center()}
	</div>
</div>
