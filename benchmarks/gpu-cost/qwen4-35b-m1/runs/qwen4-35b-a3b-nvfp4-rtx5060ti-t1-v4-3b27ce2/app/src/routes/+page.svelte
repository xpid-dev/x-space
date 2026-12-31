<script lang="ts">
	import BoardScreen from '$lib/components/BoardScreen.svelte';
	import SetupScreen from '$lib/components/SetupScreen.svelte';
	import { game, installTestSeam } from '$lib/stores/game.svelte';

	// The E2E seam stays inert unless the app is loaded with ?xspace-seam=1.
	$effect(() => {
		installTestSeam();
	});
</script>

{#if game.screen === 'setup'}
	<SetupScreen />
{:else}
	<BoardScreen />
{/if}
