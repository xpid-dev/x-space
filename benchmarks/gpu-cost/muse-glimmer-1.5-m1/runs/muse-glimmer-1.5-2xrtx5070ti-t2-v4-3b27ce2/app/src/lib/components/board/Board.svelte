<script lang="ts">
	import type { BoardFx } from "$lib/choreography";
	import { SPACES } from "$lib/engine/board";
	import type { GameState, Player, Space } from "$lib/engine/types";
	import { onMount } from "svelte";
	import type { Snippet } from "svelte";
	import Tile from "./Tile.svelte";

	let {
		players,
		visualPositions,
		activePlayerId,
		gameState,
		fx = null,
		center,
	}: {
		players: Player[];
		visualPositions: number[];
		activePlayerId: number;
		fx?: BoardFx;
		gameState: GameState;
		center: Snippet<[{ gameState: GameState }]>;
	} = $props();

	// Narrow viewports use a 6×10 perimeter (still 28 edge cells) so tiles stay
	// wide enough to read; wide viewports use the 8×8 perimeter.
	let narrow = $state(
		typeof window !== "undefined" && window.matchMedia("(max-width: 640px)").matches,
	);
	onMount(() => {
		const query = window.matchMedia("(max-width: 640px)");
		const update = () => (narrow = query.matches);
		update();
		query.addEventListener("change", update);
		return () => query.removeEventListener("change", update);
	});

	function placement(space: Space): { column: number; row: number } {
		const i = space.index;
		if (narrow) {
			if (i === 0) return { column: 6, row: 10 };
			if (i <= 5) return { column: 6 - i, row: 10 };
			if (i <= 14) return { column: 1, row: 10 - (i - 5) };
			if (i <= 19) return { column: i - 13, row: 1 };
			return { column: 6, row: i - 18 };
		}
		if (i === 0) return { column: 8, row: 8 };
		if (i === 7) return { column: 1, row: 8 };
		if (i === 14) return { column: 1, row: 1 };
		if (i === 21) return { column: 8, row: 1 };
		if (i < 7) return { column: 8 - i, row: 8 };
		if (i < 14) return { column: 1, row: i - 6 };
		if (i < 21) return { column: i - 13, row: 1 };
		return { column: 8, row: i - 20 };
	}

	function playersAt(index: number): Player[] {
		return players
			.filter((_, id) => visualPositions[id] === index)
			.map((player) => ({ ...player, position: index }));
	}
</script>

<div class="board-frame {narrow ? 'board-frame--narrow' : ''}" data-testid="board">
	{#each SPACES as space (space.index)}
		{@const place = placement(space)}
		<div style="grid-column: {place.column}; grid-row: {place.row};">
			<Tile {space} players={playersAt(space.index)} {activePlayerId} {fx} />
		</div>
	{/each}
	<div
		class="board-center"
		style="grid-column: {narrow ? '2 / 6' : '2 / 8'}; grid-row: {narrow ? '2 / 10' : '2 / 8'};"
	>
		{@render center({ gameState })}
	</div>
</div>
