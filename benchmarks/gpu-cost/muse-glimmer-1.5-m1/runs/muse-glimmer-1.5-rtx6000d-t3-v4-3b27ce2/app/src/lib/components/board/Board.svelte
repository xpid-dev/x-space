<script lang="ts">
	import { BOARD } from "$lib/engine/board";
	import type { GameState, Player } from "$lib/engine/types";
	import CommandDeck from "../hud/CommandDeck.svelte";
	import Tile from "./Tile.svelte";

	let {
		game,
		displayPositions,
		highlightPosition,
		displayDice,
		tumbling,
		animating,
		log,
		onRoll,
		onEndTurn,
		onPay,
		onNewGame,
	}: {
		game: GameState;
		displayPositions: Record<number, number>;
		highlightPosition: number | null;
		displayDice: readonly [number, number] | null;
		tumbling: boolean;
		animating: boolean;
		log: string[];
		onRoll: () => void;
		onEndTurn: () => void;
		onPay: () => void;
		onNewGame: () => void;
	} = $props();

	// 8-per-side ring: 0 bottom-right -> left along bottom -> up left -> right along top -> down right.
	function gridPos(index: number): string {
		let col: number;
		let row: number;
		if (index <= 7) { col = 8 - index; row = 8; }
		else if (index <= 14) { col = 1; row = 7 - (index - 8); }
		else if (index <= 21) { col = index - 13; row = 1; }
		else { col = 8; row = 2 + (index - 22); }
		return `grid-column: ${col}; grid-row: ${row};`;
	}

	function occupantsAt(index: number): Player[] {
		return game.players.filter((p) => (displayPositions[p.id] ?? p.position) === index);
	}
</script>

<div class="board" role="region" aria-label="28-space tactical star chart">
	{#each BOARD as space (space.index)}
		<Tile {space} occupants={occupantsAt(space.index)} active={game.players[game.currentPlayerIndex]?.position === space.index} highlighted={highlightPosition === space.index} style={gridPos(space.index)} />
	{/each}
	<div class="deck-slot">
		<CommandDeck {game} {displayDice} {tumbling} {animating} {log} {onRoll} {onEndTurn} {onPay} {onNewGame} />
	</div>
</div>

<style>
	.board {
		display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); grid-template-rows: repeat(8, minmax(0, 1fr));
		gap: 4px; padding: 8px; width: 100%; height: 100dvh; max-height: 100dvh; overflow: hidden;
		background: radial-gradient(ellipse 80% 60% at 50% 0%, #0d1830 0%, var(--background) 70%);
	}
	.deck-slot { grid-column: 2 / span 6; grid-row: 2 / span 6; min-width: 0; min-height: 0; }
	@media (max-width: 640px) {
		.board { padding: 4px; gap: 2px; }
	}
</style>
