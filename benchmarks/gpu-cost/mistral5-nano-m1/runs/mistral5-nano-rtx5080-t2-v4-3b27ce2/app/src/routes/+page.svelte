<script lang="ts">
	import { browser } from '$app/environment';
	import Board from '$lib/components/board/Board.svelte';
	import CommandDeck from '$lib/components/hud/CommandDeck.svelte';
	import SetupScreen from '$lib/components/setup/SetupScreen.svelte';
	import type { PlayerCount } from '$lib/engine/types';
	import { choreography } from '$lib/stores/choreography.svelte';
	import { game } from '$lib/stores/game.svelte';

	let screen = $state<'setup' | 'board'>('setup');

	function launch(count: PlayerCount): void {
		game.start(count);
		if (game.state) choreography.sync(game.state);
		screen = 'board';
	}

	function roll(): void {
		const result = game.roll();
		if (result) choreography.play(result);
	}

	function payFuel(): void {
		const result = game.payFuel();
		if (result) choreography.play(result, 'settled');
	}

	function finishTurn(): void {
		const state = game.endTurn();
		if (state) choreography.sync(state);
	}

	function newMission(): void {
		choreography.reset();
		game.reset();
		screen = 'setup';
	}

	$effect(() => {
		if (!browser || new URLSearchParams(window.location.search).get('test') !== '1') return;
		const hook: NonNullable<Window['__spaceMonopolyTest']> = {
			setScenario: (scenario) => {
				game.setTestScenario(scenario);
				if (game.state) choreography.sync(game.state);
			},
			queueDice: (...dice) => game.queueDice(...dice),
			getState: () => {
				const state = game.state;
				if (!state) return null;
				return {
					...state,
					players: state.players.map((player) => ({ ...player })),
					pendingDice: state.pendingDice ? { ...state.pendingDice } : null,
				};
			},
		};
		window.__spaceMonopolyTest = hook;
		return () => {
			if (window.__spaceMonopolyTest === hook) delete window.__spaceMonopolyTest;
		};
	});

	$effect(() => () => choreography.cancel());
</script>

<svelte:head>
	<title>Space Monopoly · Orbital Flight Deck</title>
	<meta name="description" content="A fast-paced hotseat mission across 28 orbital sectors." />
</svelte:head>

{#if screen === 'setup'}
	<SetupScreen onLaunch={launch} />
{:else if game.state}
	<Board gameState={game.state}>
		<CommandDeck
			gameState={game.state}
			onRoll={roll}
			onEndTurn={finishTurn}
			onPayFuel={payFuel}
			onNewGame={newMission}
		/>
	</Board>
{/if}
