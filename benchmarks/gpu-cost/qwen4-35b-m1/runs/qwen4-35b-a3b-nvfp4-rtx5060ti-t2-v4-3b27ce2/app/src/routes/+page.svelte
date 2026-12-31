<script lang="ts">
	import BoardScreen from '$lib/components/board/BoardScreen.svelte';
	import SetupScreen from '$lib/components/setup/SetupScreen.svelte';
	import { gameStore } from '$lib/stores/game.svelte';
</script>

{#if gameStore.screen === 'setup'}
	<SetupScreen />
{:else}
	<BoardScreen />
{/if}