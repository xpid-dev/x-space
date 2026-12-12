<script lang="ts">
	import VictoryModal from './VictoryModal.svelte';
	import { getMatchResult } from '$lib/engine/game';
	import type { GameState } from '$lib/engine/types';

	let {
		game,
		onNewGame,
	}: {
		game: GameState;
		onNewGame: () => void;
	} = $props();

	const result = $derived(getMatchResult(game));
</script>

{#if result}
	{#key result.winner.id}
		<VictoryModal result={result} {game} onNewGame={onNewGame} />
	{/key}
{/if}
