<script lang="ts">
	import { BOARD } from "$lib/engine/board";
	import type { GameState } from "$lib/engine/types";
	import {
		MOBILE_RING_COLS,
		MOBILE_RING_ROWS,
		RING_COLS,
		RING_ROWS,
		ringCoordinates,
	} from "$lib/geometry";
	import CommandDeck from "../hud/CommandDeck.svelte";
	import Tile from "./Tile.svelte";

	interface Props {
		game: GameState;
		/** Animated display positions (lag the settled engine state during flight). */
		displayPositions: Record<number, number>;
		hopPlayerId: number | null;
		highlights: Record<number, "warp" | "capture" | "earth">;
		dice: readonly [number, number];
		rolling: boolean;
		animating: boolean;
		log: string[];
		earthPulse: boolean;
		onRoll: () => void;
		onEndTurn: () => void;
		onPay: () => void;
		onNewGame: () => void;
	}
	let {
		game,
		displayPositions,
		hopPlayerId,
		highlights,
		dice,
		rolling,
		animating,
		log,
		earthPulse,
		onRoll,
		onEndTurn,
		onPay,
		onNewGame,
	}: Props = $props();

	// Narrow screens reflow to a 6×10 ring: tiles gain width (~64px) so
	// names and prices stay horizontal instead of squeezing into 42px rails.
	let narrow = $state(
		typeof window !== "undefined" && window.matchMedia("(max-width: 480px)").matches,
	);
	$effect(() => {
		const query = window.matchMedia("(max-width: 480px)");
		const sync = () => {
			narrow = query.matches;
		};
		sync();
		query.addEventListener("change", sync);
		return () => query.removeEventListener("change", sync);
	});
	const cols = $derived(narrow ? MOBILE_RING_COLS : RING_COLS);
	const rows = $derived(narrow ? MOBILE_RING_ROWS : RING_ROWS);

	function shipsOn(index: number) {
		return game.players
			.filter((p) => (displayPositions[p.id] ?? p.position) === index)
			.map((p) => ({
				id: p.id,
				name: p.name,
				color: p.color,
				hull: p.hull,
				active: p.id === game.players[game.currentPlayerIndex]?.id,
				hop: p.id === hopPlayerId,
			}));
	}
</script>

<div
	class="board"
	data-testid="board"
	style="grid-template-columns: {narrow ? '1.25fr repeat(4, minmax(0, 1fr)) 1.25fr' : `repeat(${cols}, minmax(0, 1fr))`}; grid-template-rows: repeat({rows}, minmax(0, 1fr));"
>
	{#each BOARD as space (space.index)}
		{@const coord = ringCoordinates(space.index, cols, rows)}
		<div style="grid-row:{coord.row + 1};grid-column:{coord.col + 1}">
			<Tile {space} ships={shipsOn(space.index)} highlight={highlights[space.index] ?? null} />
		</div>
	{/each}
	<div
		class="void"
		style="grid-row:2 / span {rows - 2};grid-column:2 / span {cols - 2}"
	>
		<CommandDeck {game} {dice} {rolling} {animating} {log} {earthPulse} {onRoll} {onEndTurn} {onPay} {onNewGame} />
	</div>
</div>

<style>
	.board {
		display: grid;
		gap: 3px;
		width: 100%;
		height: 100%;
		min-height: 0;
		padding: 3px;
		background: #060a13;
		border: 1px solid var(--border-strong);
	}
	.board > div:not(.void) {
		min-width: 0;
		min-height: 0;
		display: flex;
	}
	.board > div:not(.void) :global(.tile) {
		flex: 1;
	}
	.void {
		min-width: 0;
		min-height: 0;
		padding: 3px;
		background: radial-gradient(ellipse at center, #0c1424 0%, #060a13 75%);
		border: 1px solid var(--border);
	}
	@media (max-width: 480px) {
		.board {
			gap: 2px;
			padding: 2px;
		}
		.void {
			padding: 2px;
		}
	}
</style>
