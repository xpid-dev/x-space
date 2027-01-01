<script lang="ts">
	import type { Snippet } from "svelte";
	import { SPACES } from "$lib/engine/board";
	import type { Player } from "$lib/engine/types";
	import Tile from "./Tile.svelte";
	import ShipToken from "./ShipToken.svelte";
	import { cellFor } from "./geometry";

	let {
		players,
		visualPositions,
		currentPlayerIndex,
		children,
	}: {
		players: Player[];
		visualPositions: Record<number, number>;
		currentPlayerIndex: number;
		children: Snippet;
	} = $props();

	let host: HTMLDivElement | undefined = $state();
	let cols = $state(10);
	let rows = $state(6);

	$effect(() => {
		if (!host) return;
		const update = () => {
			const w = host?.clientWidth ?? 1000;
			const h = host?.clientHeight ?? 600;
			if (w >= h * 1.15) {
				cols = 10;
				rows = 6;
			} else if (h > w * 1.15) {
				cols = 6;
				rows = 10;
			} else {
				cols = 8;
				rows = 8;
			}
		};
		update();
		const observer = new ResizeObserver(update);
		observer.observe(host);
		return () => observer.disconnect();
	});



	function shipStyle(player: Player): string {
		const space = visualPositions[player.id] ?? player.position;
		const { col, row } = cellFor(space, cols, rows);
		const slotX = player.id % 2;
		const slotY = Math.floor(player.id / 2);
		const leftPct = ((col + 0.25 + slotX * 0.5) / cols) * 100;
		// Dock bay sits at the bottom of each tile; keep ships out of the ribbon/name area.
		const topPct = ((row + 0.66 + slotY * 0.19) / rows) * 100;
		return `left: ${leftPct}%; top: ${topPct}%;`;
	}
</script>

<div bind:this={host} class="relative h-full min-h-0 w-full" data-testid="board">
	<div
		class="grid h-full w-full gap-1"
		style="grid-template-columns: repeat({cols}, minmax(0, 1fr)); grid-template-rows: repeat({rows}, minmax(0, 1fr));"
	>
		{#each SPACES as space (space.index)}
			{@const cell = cellFor(space.index, cols, rows)}
			<div style="grid-column: {cell.col + 1}; grid-row: {cell.row + 1};" class="min-h-0 min-w-0">
				<Tile {space} active={players.some((p, i) => p.id === players[currentPlayerIndex]?.id && i === currentPlayerIndex && p.position === space.index)} />
			</div>
		{/each}
		<div class="min-h-0 min-w-0 p-1" style="grid-column: 2 / span {cols - 2}; grid-row: 2 / span {rows - 2};">
			{@render children()}
		</div>
	</div>

	<!-- Overlay ship layer: ships transition between dock slots instead of remounting inside tiles. -->
	<div class="pointer-events-none absolute inset-0" aria-hidden="false">
		{#each players as player (player.id)}
			<div
				class="absolute z-20 h-7 w-7 -translate-x-1/2 -translate-y-1/2 transition-all duration-[170ms] ease-in-out sm:h-9 sm:w-9"
				style="{shipStyle(player)} filter: drop-shadow(0 6px 6px rgba(0,0,0,0.6));"
				data-ship-overlay={player.id}
				data-testid="ship-{player.id}"
				data-space={visualPositions[player.id] ?? player.position}
			>
				<ShipToken player={{ ...player, position: visualPositions[player.id] ?? player.position }} />
			</div>
		{/each}
	</div>
</div>

<style>
	@media (prefers-reduced-motion: reduce) {
		[data-ship-overlay] { transition: none !important; }
	}
</style>
