<script lang="ts">
	import { BOARD } from "$lib/engine/board";
	import type { GameState } from "$lib/engine/types";
	import CommandDeck from "../hud/CommandDeck.svelte";
	import Tile from "./Tile.svelte";

	let {
		game,
		displayPositions,
		dice,
		rolling,
		busy,
		fx,
		log,
		onRoll,
		onEndTurn,
		onPayEscape,
		onNewGame,
	}: {
		game: GameState;
		displayPositions: readonly number[];
		dice: readonly [number, number] | null;
		rolling: boolean;
		busy: boolean;
		fx: { type: "warp" | "capture"; index: number } | null;
		log: readonly string[];
		onRoll: () => void;
		onEndTurn: () => void;
		onPayEscape: () => void;
		onNewGame: () => void;
	} = $props();

	// Narrow (phone) viewports use a 5x11 perimeter: 2*(5+11)-4 = 28 cells,
	// so tiles are ~75px wide instead of ~44px and even the longest single
	// word ("Transmission", ~66px) fits on one line; multi-word names wrap
	// at word boundaries only. Wider screens keep the 8x8 perimeter.
	let narrow = $state(
		typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches,
	);
	$effect(() => {
		const mq = window.matchMedia("(max-width: 767px)");
		const update = () => (narrow = mq.matches);
		update();
		mq.addEventListener("change", update);
		return () => mq.removeEventListener("change", update);
	});

	/** Clockwise ring mapped onto a perimeter grid (8x8, or 6x10 when narrow). */
	function gridCell(index: number): { row: number; col: number } {
		if (narrow) {
			if (index <= 4) return { row: 10, col: 4 - index };
			if (index <= 13) return { row: 14 - index, col: 0 };
			if (index <= 18) return { row: 0, col: index - 14 };
			return { row: index - 18, col: 4 };
		}
		if (index <= 7) return { row: 7, col: 7 - index };
		if (index <= 14) return { row: 14 - index, col: 0 };
		if (index <= 21) return { row: 0, col: index - 14 };
		return { row: index - 21, col: 7 };
	}

	function playersAt(position: number): number[] {
		return displayPositions
			.map((pos, id) => (pos === position ? id : -1))
			.filter((id) => id >= 0);
	}
</script>

<div class="board-frame">
	<div
		class="board-grid"
		role="region"
		aria-label="Orbital board, 28 sectors"
		style="grid-template-columns: repeat({narrow ? 5 : 8}, 1fr); grid-template-rows: repeat({narrow ? 11 : 8}, 1fr)"
	>
		{#each BOARD as space (space.index)}
			{@const cell = gridCell(space.index)}
			<div style="grid-row: {cell.row + 1}; grid-column: {cell.col + 1}" class="tile-cell">
				<Tile
					{space}
					playerIds={playersAt(space.index)}
					activePlayerId={game.currentPlayerIndex}
					fx={fx?.index === space.index ? fx.type : null}
				/>
			</div>
		{/each}
		<div
			class="deck-cell"
			style="grid-row: {narrow ? '2 / 11' : '2 / 8'}; grid-column: {narrow ? '2 / 5' : '2 / 8'}"
		>
			<CommandDeck {game} {dice} {rolling} {busy} {log} {onRoll} {onEndTurn} {onPayEscape} {onNewGame} />
		</div>
	</div>
</div>

<style>
	.board-frame {
		height: 100dvh;
		padding: clamp(0.4rem, 1.5vmin, 1rem);
		box-sizing: border-box;
	}
	.board-grid {
		display: grid;
		gap: clamp(3px, 0.7vmin, 8px);
		height: 100%;
	}
	.tile-cell {
		min-width: 0;
		min-height: 0;
	}
	.deck-cell {
		min-width: 0;
		min-height: 0;
	}
</style>
