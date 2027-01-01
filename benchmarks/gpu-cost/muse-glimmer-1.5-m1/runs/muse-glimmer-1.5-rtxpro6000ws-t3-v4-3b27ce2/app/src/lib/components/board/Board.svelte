<script lang="ts">
	import type { Snippet } from 'svelte';
	import { BOARD } from '$lib/engine/board';
	import type { Player } from '$lib/engine/types';
	import Tile from './Tile.svelte';

	let {
		displayPositions,
		players,
		activePlayerId,
		flyingPlayerId = null,
		captureIndex = null,
		hud,
	}: {
		/** player id → currently displayed space (choreography may lag engine). */
		displayPositions: Record<number, number>;
		players: Player[];
		activePlayerId: number;
		flyingPlayerId?: number | null;
		captureIndex?: number | null;
		hud: Snippet;
	} = $props();

	let frame = $state<HTMLDivElement | null>(null);
	let cols = $state(8);
	// Tile density follows the *cell* size, not the viewport: a 768px-wide
	// portrait board still has short cells that cannot carry desktop type.
	let density = $state<'full' | 'compact' | 'narrow'>('full');

	// Aspect-adaptive perimeter: W + H = 16 keeps all 28 ring spaces.
	// Landscape → 10×6, portrait → 6×10; cells are 1fr so the board fills the viewport.
	$effect(() => {
		const el = frame;
		if (!el) return;
		const update = () => {
			const nextCols = el.clientWidth < 480 ? 5 : el.clientWidth >= el.clientHeight * 1.15 ? 10 : 6;
			const nextRows = 16 - nextCols;
			const cs = getComputedStyle(el);
			const grid = el.firstElementChild;
			const gap = grid ? parseFloat(getComputedStyle(grid).rowGap) || 0 : 0;
			const cellW =
				(el.clientWidth -
					parseFloat(cs.paddingLeft) -
					parseFloat(cs.paddingRight) -
					(nextCols - 1) * gap) /
				nextCols;
			const cellH =
				(el.clientHeight -
					parseFloat(cs.paddingTop) -
					parseFloat(cs.paddingBottom) -
					(nextRows - 1) * gap) /
				nextRows;
			cols = nextCols;
			density =
				cellW < 88 || cellH < 80
					? 'narrow'
					: cellW < 115 || cellH < 120
						? 'compact'
						: 'full';
		};
		update();
		const observer = new ResizeObserver(update);
		observer.observe(el);
		return () => observer.disconnect();
	});

	const rows = $derived(16 - cols);

	function placement(index: number): { row: number; col: number } {
		const w = cols;
		const h = 16 - w;
		if (index < w) return { row: h, col: w - index }; // bottom, right → left
		if (index < w + h - 2) return { row: h - 1 - (index - w), col: 1 }; // left, bottom → top
		if (index < 2 * w + h - 2) return { row: 1, col: index - (w + h - 2) + 1 }; // top, left → right
		return { row: 2 + (index - (2 * w + h - 2)), col: w }; // right, top → bottom
	}

	function occupantsFor(index: number): Player[] {
		return players
			.filter((p) => displayPositions[p.id] === index)
			.map((p) => ({ ...p, position: index }))
			.sort((a, b) => a.id - b.id);
	}
</script>

<div class="board-frame" bind:this={frame} data-testid="board">
	<div
		class="board-grid"
		style="grid-template-columns: repeat({cols}, 1fr); grid-template-rows: repeat({rows}, 1fr);"
	>
		{#each BOARD as space (space.index)}
			{@const pos = placement(space.index)}
			<div style="grid-row: {pos.row}; grid-column: {pos.col};" class="tile-slot">
				<Tile
					{density}
					{space}
					occupants={occupantsFor(space.index)}
					{flyingPlayerId}
					active={space.index === (displayPositions[activePlayerId] ?? -1)}
					capture={captureIndex === space.index}
				/>
			</div>
		{/each}
		<div
			class="hud-slot"
			style="grid-row: 2 / span {rows - 2}; grid-column: 2 / span {cols - 2};"
		>
			{@render hud()}
		</div>
	</div>
</div>

<style>
	.board-frame {
		height: 100dvh;
		padding: clamp(6px, 1.2vmin, 16px);
		background:
			radial-gradient(50% 40% at 50% 50%, rgba(75, 225, 255, 0.06), transparent 65%),
			var(--background);
	}
	.board-grid {
		display: grid;
		gap: clamp(4px, 0.7vmin, 8px);
		height: 100%;
		width: 100%;
	}
	.tile-slot {
		min-width: 0;
		min-height: 0;
	}
	.tile-slot :global(.tile) {
		height: 100%;
	}
	.hud-slot {
		min-width: 0;
		min-height: 0;
	}
</style>
