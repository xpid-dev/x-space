<script lang="ts">
	import type { Snippet } from 'svelte';
	import { BOARD } from '$lib/engine/board';
	import { enhancedGraphicsEnabled } from '$lib/stores/graphics.svelte';
	import { gameState } from '$lib/stores/game.svelte';
	import { inspectSpace } from '$lib/stores/game.svelte';
	import { animatingPlayer } from '$lib/stores/ship-anim.svelte';
	import BoardTile from './BoardTile.svelte';
	import ShipAnimationLayer from './ShipAnimationLayer.svelte';

	let { children }: { children: Snippet } = $props();

	const active = $derived(gameState());
	const activeId = $derived(active.players[active.currentPlayerIndex]?.id ?? null);
	const enhanced = $derived(enhancedGraphicsEnabled());

	function occupantsAt(index: number) {
		// While the Enhanced ship animation is in flight the moving ship's tile
		// yields to the animated overlay token (restored on animation end).
		const flying = animatingPlayer();
		return active.players.filter((player) => player.position === index && player.id !== flying);
	}

	function ownerAt(index: number) {
		const record = active.ownership[index];
		return record ? (active.players[record.owner] ?? null) : null;
	}

	function recordAt(index: number) {
		return active.ownership[index] ?? null;
	}
</script>

<div
	class="relative grid aspect-square w-full grid-cols-8 grid-rows-8 gap-1 rounded-xl border border-border/60 bg-background/40 p-1.5 sm:gap-1.5 sm:p-2"
	role="grid"
	aria-label="Space Monopoly 28-space board"
	data-testid="game-board"
>
	{#each BOARD as space (space.index)}
		<BoardTile
			{space}
			occupants={occupantsAt(space.index)}
			highlight={activeId !== null && occupantsAt(space.index).some((o) => o.id === activeId)}
			owner={ownerAt(space.index)}
			record={recordAt(space.index)}
			onInspect={() => inspectSpace(space.index)}
		/>
	{/each}

	<div
		class="col-start-2 col-end-8 row-start-2 row-end-8 flex min-h-0 min-w-0 items-center justify-center"
		data-testid="board-center"
	>
		{@render children()}
	</div>

	{#if enhanced}
		<ShipAnimationLayer />
	{/if}
</div>