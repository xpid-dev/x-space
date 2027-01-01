<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import type { Player, Space } from '$lib/engine/types';
	import BoardTile from './BoardTile.svelte';
	import { colsForAspect, ringPosition } from './geometry';

	let {
		spaces,
		players,
		displayPositions,
		activePlayerId,
		fxSpace = null,
		fxKind = 'warp',
		deck,
	}: {
		spaces: readonly Space[];
		players: readonly Player[];
		displayPositions: Record<number, number>;
		activePlayerId: number;
		fxSpace?: number | null;
		fxKind?: 'warp' | 'capture' | 'earth';
		deck: Snippet;
	} = $props();

	let wrapEl: HTMLDivElement | undefined = $state();
	let cols = $state(8);
	let rows = $state(8);
	let isMobile = $state(false);

	onMount(() => {
		if (!wrapEl) return;
		const measure = () => {
			const rect = wrapEl?.getBoundingClientRect();
			if (!rect || rect.width === 0) return;
			isMobile = rect.width < 640;
			// Mobile: force wide 6×10 tiles so long sector names fit without breaking.
			const nextCols = isMobile ? 6 : colsForAspect(rect.width / Math.max(1, rect.height));
			cols = nextCols;
			rows = 16 - nextCols;
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(wrapEl);
		return () => observer.disconnect();
	});

	const displayPlayers = $derived(
		players.map((p) => ({ ...p, position: displayPositions[p.id] ?? p.position })),
	);
</script>

<div bind:this={wrapEl} class="flex min-h-0 flex-1 flex-col gap-2">
	<div
		class="grid min-h-0 flex-1 gap-1 sm:gap-1.5"
		style="grid-template-columns: repeat({cols}, minmax(0, 1fr)); grid-template-rows: repeat({rows}, minmax(0, 1fr));"
		role="group"
		aria-label="Orbital board, 28 sectors"
	>
		{#each spaces as space (space.index)}
			{@const cell = ringPosition(space.index, cols, rows)}
			<BoardTile
				{space}
				row={cell.row}
				col={cell.col}
				{activePlayerId}
				fx={fxSpace === space.index ? fxKind : null}
				tokens={displayPlayers.filter((p) => p.position === space.index)}
			/>
		{/each}
		{#if !isMobile}
			<div
				class="flex min-h-0 min-w-0 items-center justify-center p-2"
				style="grid-column: 2 / span {cols - 2}; grid-row: 2 / span {rows - 2};"
			>
				{@render deck()}
			</div>
		{/if}
	</div>
	{#if isMobile}
		<div class="min-h-0 shrink-0">{@render deck()}</div>
	{/if}
</div>
