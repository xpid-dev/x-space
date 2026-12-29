<script lang="ts">
	import BoardScreen from "$lib/components/BoardScreen.svelte";
	import HelpScreen from "$lib/components/HelpScreen.svelte";
	import SetupScreen from "$lib/components/SetupScreen.svelte";
	import { game } from "$lib/stores/game.svelte";
	import { installTestSeam, isTestMode } from "$lib/test-seam";

	// Determinism seam for E2E: window.__xspace, installed only with ?test=1.
	$effect(() => {
		if (!isTestMode()) return;
		return installTestSeam();
	});
</script>

<div class="screen-frame" data-screen={game.screen}>
	{#key game.screen}
		<div class="screen-swap">
			{#if game.screen === "setup"}
				<SetupScreen />
			{:else}
				<BoardScreen />
			{/if}
		</div>
	{/key}
	<!-- Help overlays whichever screen is active; it never disrupts a turn. -->
	<HelpScreen />
</div>
