<script lang="ts">
	import BoardScreen from "$lib/components/BoardScreen.svelte";
	import SetupScreen from "$lib/components/SetupScreen.svelte";
	import { gameStore } from "$lib/stores/game.svelte";
	import { registerTestSeam } from "$lib/stores/test-seam";

	// Narrow typed E2E seam (ENGINEERING §3) — client-only, inert in play.
	$effect(() => {
		registerTestSeam();
	});
</script>

{#if gameStore.screen === "setup"}
	<SetupScreen />
{:else}
	<BoardScreen />
{/if}