<script lang="ts">
	import { onMount } from 'svelte';
	import Board from '$lib/components/board/Board.svelte';
	import SetupScreen from '$lib/components/SetupScreen.svelte';
	import { GameController } from '$lib/stores/game.svelte';

	const controller = new GameController();

	onMount(() => {
		if (new URLSearchParams(window.location.search).get('test') === '1') controller.enableTestSeam();
		return () => controller.disableTestSeam();
	});
</script>

<svelte:head>
	<title>Space Monopoly // Orbital Flight Deck</title>
	<meta name="description" content="A fast-paced hotseat mission across a 28-sector orbital ring." />
</svelte:head>

{#if controller.screen === 'setup'}
	<SetupScreen {controller} />
{:else if controller.game}
	<Board {controller} />
{/if}
