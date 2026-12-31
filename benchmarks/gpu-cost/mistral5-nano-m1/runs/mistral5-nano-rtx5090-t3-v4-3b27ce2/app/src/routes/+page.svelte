<script lang="ts">
	import Board from '$lib/components/board/Board.svelte';
	import SetupScreen from '$lib/components/SetupScreen.svelte';
	import { gameController } from '$lib/stores/game.svelte';
</script>

<svelte:head>
	<title>Space Monopoly · Orbital Flight Deck</title>
	<meta name="description" content="A fast-paced hotseat mission across a 28-sector orbital star chart." />
</svelte:head>

{#if gameController.screen === 'setup'}
	<SetupScreen onLaunch={(count) => gameController.start(count)} />
{:else}
	<Board />
{/if}
