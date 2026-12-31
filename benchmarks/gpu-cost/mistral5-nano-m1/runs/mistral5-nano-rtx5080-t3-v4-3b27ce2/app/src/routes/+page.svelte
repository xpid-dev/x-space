<script lang="ts">
	import GameScreen from '$lib/components/GameScreen.svelte';
	import SetupScreen from '$lib/components/setup/SetupScreen.svelte';
	import { parseDiceQueue } from '$lib/components/board/choreography';
	import type { DiceRoll, PlayerCount } from '$lib/engine/types';

	let screen = $state<'setup' | 'game'>('setup');
	let playerCount = $state<PlayerCount>(2);
	let initialDice = $state<readonly DiceRoll[]>([]);

	function launch(): void {
		initialDice = parseDiceQueue(window.location.search);
		screen = 'game';
	}
</script>

<svelte:head>
	<title>Space Monopoly — Orbital Flight Deck</title>
	<meta name="theme-color" content="#060a13" />
</svelte:head>

{#if screen === 'setup'}
	<SetupScreen
		{playerCount}
		onCountChange={(count: PlayerCount) => {
			playerCount = count;
		}}
		onLaunch={launch}
	/>
{:else}
	<GameScreen {playerCount} {initialDice} onExit={() => (screen = 'setup')} />
{/if}
