<script lang="ts">
	import { SPACES } from '$lib/engine/board';
	import { FLEET } from './fleet';
	import { boardDimensions, ringCell } from './geometry';
	import CommandDeck from '../hud/CommandDeck.svelte';
	import type { Phase } from '../hud/phase';
	import Tile from './Tile.svelte';
	import type { GameState } from '$lib/engine/types';

	interface Props {
		game: GameState;
		displayPositions: number[];
		hoppingPlayerId: number | null;
		highlightedIndex: number | null;
		settled: boolean;
		phase: Phase;
		dice: [number, number];
		rolling: boolean;
		log: string[];
		onRoll: () => void;
		onEndTurn: () => void;
		onPayFuel: () => void;
		onNewGame: () => void;
	}
	let {
		game,
		displayPositions,
		hoppingPlayerId,
		highlightedIndex,
		settled,
		phase,
		dice,
		rolling,
		log,
		onRoll,
		onEndTurn,
		onPayFuel,
		onNewGame,
	}: Props = $props();

	let container: HTMLElement | undefined = $state();
	let dims = $state({ cols: 8, rows: 8 });

	$effect(() => {
		if (!container) return;
		const update = () => {
			if (!container) return;
			dims = boardDimensions(container.clientWidth / Math.max(1, container.clientHeight));
		};
		update();
		const observer = new ResizeObserver(update);
		observer.observe(container);
		return () => observer.disconnect();
	});

	const occupantsFor = (index: number) =>
		game.players
			.filter((_, i) => displayPositions[i] === index)
			.map((p) => ({
				id: p.id,
				name: p.name,
				color: FLEET[p.id]?.color ?? '#4be1ff',
				active: p.id === game.currentPlayerIndex,
				inBlackHole: p.inBlackHole,
			}));
</script>

<main
	bind:this={container}
	class="board-shell"
	data-testid="board"
	data-settled={settled}
	data-cols={dims.cols}
	data-rows={dims.rows}
>
	<h1 class="sr-only">Space Monopoly — tactical star chart</h1>
	<div
		class="board-grid"
		style="grid-template-columns: repeat({dims.cols}, 1fr); grid-template-rows: repeat({dims.rows}, 1fr);"
	>
		{#each SPACES as space (space.index)}
			{@const cell = ringCell(space.index, dims.cols, dims.rows)}
			<Tile
				{space}
				column={cell.column}
				row={cell.row}
				occupants={occupantsFor(space.index)}
				{hoppingPlayerId}
				highlighted={highlightedIndex === space.index}
			/>
		{/each}
		<div
			class="deck-void"
			style="grid-column: 2 / span {dims.cols - 2}; grid-row: 2 / span {dims.rows - 2};"
		>
			<CommandDeck state={game} {phase} {dice} {rolling} {log} {onRoll} {onEndTurn} {onPayFuel} {onNewGame} />
		</div>
	</div>
</main>

<style>
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0, 0, 0, 0);
		white-space: nowrap;
	}
	.board-shell {
		width: 100%;
		height: 100dvh;
		padding: 8px;
		box-sizing: border-box;
	}
	.board-grid {
		display: grid;
		gap: 4px;
		width: 100%;
		height: 100%;
		min-height: 0;
	}
	.deck-void {
		min-width: 0;
		min-height: 0;
		display: flex;
	}
	.deck-void :global(.command-deck) {
		flex: 1;
	}
</style>
