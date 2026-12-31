<script lang="ts">
	import BoardScreen from "$lib/components/board/BoardScreen.svelte";
	import SetupScreen from "$lib/components/setup/SetupScreen.svelte";
	import { gameStore } from "$lib/stores/game.svelte";

	// Wire the ?testSeed= dice seam once on mount; dispose timers on teardown.
	$effect(() => {
		gameStore.init();
		return () => gameStore.dispose();
	});
</script>

{#if gameStore.screen === "setup"}
	<SetupScreen />
{:else}
	<BoardScreen />
{/if}