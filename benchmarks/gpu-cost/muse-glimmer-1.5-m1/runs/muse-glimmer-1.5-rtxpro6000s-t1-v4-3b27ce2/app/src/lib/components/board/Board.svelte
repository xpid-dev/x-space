<script lang="ts">
	import type { FlightFx } from "$lib/choreography";
	import { SPACES } from "$lib/engine/board";
	import type { GameState } from "$lib/engine/types";
	import type { Snippet } from "svelte";
	import Tile from "./Tile.svelte";

	interface Props {
		gameState: GameState;
		visualPositions: Record<number, number>;
		animating: boolean;
		flightFx: FlightFx | null;
		hud: Snippet;
	}
	let { gameState, visualPositions, animating, flightFx, hud }: Props = $props();

	/**
	 * Ring coordinates on an 8×8 perimeter grid (2(8+8)−4 = 28). Corners land
	 * exactly 7 steps apart; tile cells stretch to the viewport aspect, so the
	 * geometry adapts instead of forcing square cells. Returned as
	 * "colStart / colEnd / rowStart / rowEnd".
	 */
	function placement(index: number): string {
		let col: number;
		let row: number;
		if (index === 0) {
			col = 7;
			row = 7;
		} else if (index <= 6) {
			col = 7 - index;
			row = 7;
		} else if (index === 7) {
			col = 0;
			row = 7;
		} else if (index <= 13) {
			col = 0;
			row = 7 - (index - 7);
		} else if (index === 14) {
			col = 0;
			row = 0;
		} else if (index <= 20) {
			col = index - 14;
			row = 0;
		} else if (index === 21) {
			col = 7;
			row = 0;
		} else {
			col = 7;
			row = index - 21;
		}
		return `${col + 1} / ${col + 2} / ${row + 1} / ${row + 2}`;
	}

	const activePlayerId = $derived(gameState.players[gameState.currentPlayerIndex]?.id ?? 0);

	/** Narrow viewports use compact tile copy (short names / compressed readouts). */
	let compact = $state(typeof window !== "undefined" && window.matchMedia("(max-width: 559px)").matches);
	$effect(() => {
		const mq = window.matchMedia("(max-width: 559px)");
		compact = mq.matches;
		const onChange = (e: MediaQueryListEvent) => {
			compact = e.matches;
		};
		mq.addEventListener("change", onChange);
		return () => mq.removeEventListener("change", onChange);
	});
</script>

<div
	data-testid="board"
	data-animating={animating}
	class="grid h-full min-h-0 w-full min-w-0 gap-0 p-0 sm:gap-1.5 sm:p-2"
	style="grid-template-columns: repeat(8, minmax(0, 1fr)); grid-template-rows: repeat(8, minmax(0, 1fr));"
>
	{#each SPACES as space (space.index)}
		<Tile
			{space}
			placement={placement(space.index)}
			{activePlayerId}
			{flightFx}
			{compact}
			ships={gameState.players.filter((p) => visualPositions[p.id] === space.index)}
		/>
	{/each}
	<div
		class="min-h-0 min-w-0 overflow-hidden"
		style="grid-column: 2 / 8; grid-row: 2 / 8;"
	>
		{@render hud()}
	</div>
</div>
