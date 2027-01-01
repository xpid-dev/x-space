<script lang="ts">
	import { BOARD } from "$lib/engine/board";
	import type { GameState } from "$lib/engine/types";
	import { perimeterPositions } from "$lib/view/boardGeometry";
	import type { Snippet } from "svelte";
	import Tile from "./Tile.svelte";

	let { gameState, displayPositions, flyingPlayerId = null, center }: {
		gameState: GameState;
		/** View-layer display positions (choreography), indexed by player id. */
		displayPositions: number[];
		flyingPlayerId?: number | null;
		center: Snippet;
	} = $props();

	const activePlayerId = $derived(gameState.currentPlayerIndex);

	// ≤640px the 8×8 ring squeezes tiles to ~43px, too narrow for any
	// horizontal name. A 6×10 perimeter keeps 28 cells but widens tiles
	// to ~61px so names fit on word boundaries; the centre void narrows
	// to 4 columns and the Command Deck stacks (see CommandDeck.svelte).
	let narrow = $state(false);
	$effect(() => {
		if (typeof window === "undefined") return;
		const mq = window.matchMedia("(max-width: 640px)");
		narrow = mq.matches;
		const onChange = (e: MediaQueryListEvent) => (narrow = e.matches);
		mq.addEventListener("change", onChange);
		return () => mq.removeEventListener("change", onChange);
	});

	const cols = $derived(narrow ? 6 : 8);
	const rows = $derived(narrow ? 10 : 8);
	const positions = $derived(perimeterPositions(cols, rows));
</script>

<div
	class="board"
	data-layout={narrow ? "perimeter-6x10" : "adaptive-8x8"}
	style="grid-template-columns: repeat({cols}, 1fr); grid-template-rows: repeat({rows}, 1fr)"
	role="region"
	aria-label="Space Monopoly board, 28 spaces"
>
	{#each BOARD as space (space.index)}
		<Tile
			{space}
			row={positions[space.index]?.row ?? 1}
			col={positions[space.index]?.col ?? 1}
			activePlayerId={activePlayerId}
			{flyingPlayerId}
			docked={gameState.players
				.filter((p) => (displayPositions[p.id] ?? p.position) === space.index)
				.map((player) => ({ player, slot: player.id }))}
		/>
	{/each}
	<div class="center-void" style="grid-row: 2 / {rows}; grid-column: 2 / {cols}">
		{@render center()}
	</div>
</div>

<style>
	.board {
		position: relative;
		display: grid;
		gap: 6px;
		width: 100vw;
		height: 100dvh;
		padding: 8px;
		box-sizing: border-box;
		background:
			radial-gradient(circle at 50% 50%, rgba(143, 123, 255, 0.08), transparent 55%),
			radial-gradient(1px 1px at 12% 22%, #9aa7c0 60%, transparent 61%),
			radial-gradient(1px 1px at 82% 14%, #9aa7c0 60%, transparent 61%),
			radial-gradient(1px 1px at 68% 84%, #9aa7c0 60%, transparent 61%),
			radial-gradient(1px 1px at 28% 78%, #9aa7c0 60%, transparent 61%),
			var(--background);
		perspective: 1200px;
		overflow: hidden;
	}
	.center-void { display: grid; place-items: center; min-width: 0; min-height: 0; overflow: auto; }
	@media (max-width: 640px) {
		.board { gap: 3px; padding: 4px; }
	}
</style>
