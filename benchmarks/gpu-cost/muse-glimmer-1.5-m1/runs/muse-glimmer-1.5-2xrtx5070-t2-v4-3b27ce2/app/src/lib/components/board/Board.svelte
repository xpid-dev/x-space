<script lang="ts">
	import { pickGeometry, ringPosition } from "$lib/board-geometry.js";
	import { BOARD } from "$lib/engine/board.js";
	import type { GameState } from "$lib/engine/types.js";
	import CommandDeck from "../hud/CommandDeck.svelte";
	import Tile from "./Tile.svelte";

	interface Props {
		game: GameState;
		displayPositions: Record<string, number>;
		busy: boolean;
		rolling: boolean;
		highlightIndex: number | null;
		log: string[];
		onRoll: () => void;
		onEndTurn: () => void;
		onPayEscape: () => void;
		onNewGame: () => void;
	}

	let { game, displayPositions, busy, rolling, highlightIndex, log, onRoll, onEndTurn, onPayEscape, onNewGame }: Props = $props();

	let wrapper: HTMLDivElement | undefined = $state();
	let size = $state({ width: 1440, height: 900 });
	const geometry = $derived(pickGeometry(size.width, size.height));

	$effect(() => {
		if (!wrapper || typeof ResizeObserver === "undefined") return;
		const observer = new ResizeObserver((entries) => {
			const entry = entries[0];
			if (!entry) return;
			size = { width: entry.contentRect.width, height: entry.contentRect.height };
		});
		observer.observe(wrapper);
		return () => observer.disconnect();
	});
</script>

<div bind:this={wrapper} class="board-frame">
	<div
		class="board-grid"
		role="region"
		aria-label="Star chart board"
		style="grid-template-columns: repeat({geometry.W}, minmax(0, 1fr)); grid-template-rows: repeat({geometry.H}, minmax(0, 1fr));"
	>
		{#each BOARD as space (space.index)}
			{@const pos = ringPosition(space.index, geometry.W, geometry.H)}
			<Tile
				{space}
				x={pos.x}
				y={pos.y}
				playersAt={game.players.filter((p) => displayPositions[p.id] === space.index)}
				activePlayerId={game.players[game.currentPlayerIndex]?.id ?? ""}
				displayPosition={space.index}
				highlighted={highlightIndex === space.index}
			/>
		{/each}
		<div class="hud" style="grid-column: 2 / span {geometry.W - 2}; grid-row: 2 / span {geometry.H - 2}">
			<CommandDeck {game} {busy} {rolling} {log} {onRoll} {onEndTurn} {onPayEscape} {onNewGame} />
		</div>
	</div>
</div>

<style>
	.board-frame {
		width: 100%;
		height: 100dvh;
		padding: 6px;
		box-sizing: border-box;
		overflow: hidden;
	}
	.board-grid {
		display: grid;
		gap: 3px;
		width: 100%;
		height: 100%;
		min-height: 0;
	}
	.hud {
		min-width: 0;
		min-height: 0;
		overflow: hidden;
	}
</style>
