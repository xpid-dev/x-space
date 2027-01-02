<script lang="ts">
	import { gameStore } from '$lib/stores/game.svelte';
	import SetupScreen from '$lib/components/screens/SetupScreen.svelte';
	import ResumeScreen from '$lib/components/screens/ResumeScreen.svelte';
	import HelpScreen from '$lib/components/screens/HelpScreen.svelte';
	import Board from '$lib/components/board/Board.svelte';
</script>

{#if gameStore.screen === 'setup'}
	<SetupScreen />
{:else if gameStore.screen === 'resume'}
	<ResumeScreen />
{:else if gameStore.screen === 'help'}
	<HelpScreen />
{:else}
	<Board />
{/if}