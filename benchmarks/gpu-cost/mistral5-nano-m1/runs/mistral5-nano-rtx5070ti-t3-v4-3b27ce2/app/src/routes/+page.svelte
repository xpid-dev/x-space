<script lang="ts">
	import { onMount } from 'svelte';
	import GameScreen from '$lib/components/game/GameScreen.svelte';
	import SetupScreen from '$lib/components/setup/SetupScreen.svelte';
	import { createGame } from '$lib/engine/game';
	import type { GameState, PlayerCount } from '$lib/engine/types';
	import {
		clearQueuedDice,
		createE2EScenario,
		installE2EHook,
		queueDice,
		type E2EScenario,
	} from '$lib/test-hooks';

	let screen = $state<'setup' | 'game'>('setup');
	let game = $state<GameState | null>(null);
	let revision = $state(0);

	function launchMission(playerCount: PlayerCount): void {
		game = createGame(playerCount);
		revision += 1;
		screen = 'game';
	}

	function updateGame(next: GameState): void {
		game = next;
	}

	function returnToSetup(): void {
		clearQueuedDice();
		game = null;
		revision += 1;
		screen = 'setup';
	}

	function applyScenario(scenario: E2EScenario): void {
		clearQueuedDice();
		game = createE2EScenario(scenario);
		revision += 1;
		screen = 'game';
	}

	onMount(() => {
		if (new URLSearchParams(window.location.search).get('e2e') !== '1') return;
		return installE2EHook({
			getState: () => game,
			setScenario: applyScenario,
			setNextDice: queueDice,
		});
	});
</script>

{#if screen === 'setup' || !game}
	<SetupScreen onLaunch={launchMission} />
{:else}
	{#key revision}
		<GameScreen {game} onGameChange={updateGame} onNewGame={returnToSetup} />
	{/key}
{/if}
