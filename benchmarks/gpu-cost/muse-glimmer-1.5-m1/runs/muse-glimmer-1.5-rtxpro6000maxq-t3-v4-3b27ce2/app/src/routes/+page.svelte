<script lang="ts">
	import Board from "$lib/components/board/Board.svelte";
	import SetupScreen from "$lib/components/SetupScreen.svelte";
	import { gameStore, parseDiceQueue } from "$lib/stores/game.svelte";

	$effect(() => {
		gameStore.setDiceQueue(parseDiceQueue(new URLSearchParams(window.location.search).get("diceQueue")));
	});
</script>

{#if gameStore.screen === "setup"}
	<SetupScreen />
{:else}
	<Board />
{/if}
