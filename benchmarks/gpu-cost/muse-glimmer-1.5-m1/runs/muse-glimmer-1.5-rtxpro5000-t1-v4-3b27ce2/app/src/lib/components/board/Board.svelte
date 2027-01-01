<script lang="ts">
	import type { Snippet } from 'svelte';
	import { BOARD } from '$lib/engine/board';
	import type { Player } from '$lib/engine/types';
	import { dockSlot, ringToGrid } from '$lib/boardLayout';
	import ShipToken from './ShipToken.svelte';
	import Tile from './Tile.svelte';

	let {
		players,
		displayPositions,
		activePlayerId,
		animating,
		hoppingPlayerId = null,
		warpingPlayerId = null,
		fx,
		hud,
		centerHud = true,
	}: {
		players: Player[];
		displayPositions: Record<number, number>;
		activePlayerId: number;
		animating: boolean;
		hoppingPlayerId?: number | null;
		warpingPlayerId?: number | null;
		fx: Record<number, string> | null;
		hud: Snippet;
		centerHud?: boolean;
	} = $props();

	function orientationOf(index: number): 'bottom' | 'left' | 'top' | 'right' {
		if (index <= 7) return 'bottom';
		if (index <= 14) return 'left';
		if (index <= 21) return 'top';
		return 'right';
	}

	// Slot index of each player among occupants of their display cell.
	function slotFor(player: Player): number {
		const pos = displayPositions[player.id] ?? player.position;
		return players.filter((p) => (displayPositions[p.id] ?? p.position) === pos).findIndex(
			(p) => p.id === player.id,
		);
	}

	function tokenStyle(player: Player): string {
		const pos = displayPositions[player.id] ?? player.position;
		const cell = ringToGrid(pos);
		const slot = dockSlot(slotFor(player));
		const left = ((cell.col + slot.x / 100) / 8) * 100;
		const top = ((cell.row + slot.y / 100) / 8) * 100;
		return `left: ${left}%; top: ${top}%;`;
	}
</script>

<div
	class="relative grid h-full min-h-0 w-full grid-cols-8 grid-rows-8 gap-px overflow-hidden border border-[var(--border-strong)] bg-[var(--border)] shadow-2xl"
	data-testid="board"
	data-choreography={animating ? 'animating' : 'idle'}
>
	{#each BOARD as space (space.index)}
		{@const cell = ringToGrid(space.index)}
		<div class="min-h-0 min-w-0" style="grid-row: {cell.row + 1}; grid-column: {cell.col + 1}">
			<Tile {space} orientation={orientationOf(space.index)} fx={fx?.[space.index] ?? null} />
		</div>
	{/each}

	<!-- Center void: rows 3–6, cols 3–6 (1-based). -->
	<div class="min-h-0 min-w-0" style="grid-row: 3 / span 4; grid-column: 3 / span 4">
		{#if centerHud}
			{@render hud()}
		{:else}
			<div class="flex h-full items-center justify-center border border-border bg-[var(--card)] p-2 text-center">
				<p class="font-mono text-[10px] tracking-[0.18em] text-[var(--signal-ion)] uppercase">
					Space Monopoly<br />Orbital Flight Deck
				</p>
			</div>
		{/if}
	</div>

	<!-- Ship overlay: positioned by displayPosition so hops animate in place. -->
	<div class="pointer-events-none absolute inset-0 z-10">
		{#each players as player (player.id)}
			<div
				class="absolute aspect-square h-[3.5%] w-auto -translate-x-1/2 -translate-y-1/2 transition-all duration-200 ease-out"
				style={tokenStyle(player)}
				data-testid="ship-{player.id}"
				data-position={displayPositions[player.id] ?? player.position}
				data-settled-position={player.position}
				role="img"
				aria-label="{player.name} at sector {player.position}"
			>
				<ShipToken
					{player}
					active={player.id === activePlayerId}
					hopping={hoppingPlayerId === player.id}
					warping={warpingPlayerId === player.id}
				/>
			</div>
		{/each}
	</div>
</div>
