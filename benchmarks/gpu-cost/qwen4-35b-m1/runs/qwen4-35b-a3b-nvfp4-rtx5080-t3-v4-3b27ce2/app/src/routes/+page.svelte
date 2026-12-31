<script lang="ts">
	import { browser } from '$app/environment';
	import BoardScreen from '$lib/components/board/BoardScreen.svelte';
	import SetupScreen from '$lib/components/setup/SetupScreen.svelte';
	import { initMotionPreference } from '$lib/stores/choreography.svelte';
	import { gameStore, setDiceQueue, snapshot, startGame, settledNow } from '$lib/stores/game.svelte';
	import type { XSpaceSeam } from '$lib/stores/test-seam';

	// Reduced-motion preference drives every choreography duration (0ms collapse).
	$effect(() => initMotionPreference());

	// Typed E2E test seam — browser-only, registered after mount, removed on teardown.
	$effect(() => {
		if (!browser) return;
		const seam: XSpaceSeam = {
			setDiceQueue,
			snapshot,
			settled: settledNow,
			startGame,
		};
		window.__xspace = seam;
		return () => {
			delete window.__xspace;
		};
	});
</script>

{#if gameStore.screen === 'setup'}
	<SetupScreen />
{:else}
	<BoardScreen />
{/if}