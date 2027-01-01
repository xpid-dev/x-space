<script lang="ts">
	import { onMount } from 'svelte';
	import Board from '$lib/components/board/Board.svelte';
	import {
		ARRIVAL_MS,
		CAPTURE_MS,
		HOP_MS,
		HOP_START_MS,
		WARP_MS,
		parseDiceParam,
		reducedMotion,
		sleep,
	} from '$lib/components/board/choreo.js';
	import CommandDeck from '$lib/components/hud/CommandDeck.svelte';
	import SetupScreen from '$lib/components/setup/SetupScreen.svelte';
	import {
		createGame,
		endTurn,
		escapeBlackHoleByPayment,
		rollDiceAndMove,
	} from '$lib/engine/game.js';
	import type { GameState, TurnEvent } from '$lib/engine/types.js';

	let screen = $state<'setup' | 'board'>('setup');
	let game = $state<GameState | null>(null);
	let displayPositions = $state<number[]>([]);
	let animating = $state(false);
	let rolling = $state(false);
	let diceValues = $state<readonly [number, number] | null>(null);
	let hoppingPlayerId = $state<string | null>(null);
	let log = $state<string[]>([]);
	let diceQueue = $state<readonly [number, number][]>([]);
	let generation = 0;

	onMount(() => {
		diceQueue = parseDiceParam(window.location.search);
	});

	function describe(event: TurnEvent, callsign: string): string {
		switch (event.type) {
			case 'dice':
				return `${callsign} rolled ${event.roll[0]} + ${event.roll[1]} = ${event.roll[0] + event.roll[1]}`;
			case 'passed-earth':
				return 'Earth Flyby: +200 CR Mission Grant credited';
			case 'warp':
				return `${callsign} warped via Wormhole ${event.from === 7 ? 'Alpha' : 'Beta'} -> Sector ${event.to}`;
			case 'black-hole-trapped':
				return 'Event Horizon lock - roll doubles or burn 50 CR thruster fuel';
			case 'black-hole-escaped':
				return `${callsign} escaped the Black Hole on doubles`;
			case 'black-hole-autopaid':
				return `${callsign} auto-paid 50 CR thruster fuel`;
			case 'black-hole-still-trapped':
				return `${callsign} is still trapped in the Event Horizon`;
			case 'moved':
				return `${callsign} arrived at Sector ${event.to}`;
		}
	}

	function launch(count: 2 | 3 | 4): void {
		generation++;
		game = createGame(count);
		displayPositions = game.players.map(() => 0);
		diceValues = null;
		animating = false;
		log = [`Mission launched - ${count} commanders aboard. ${game.players[0]?.callsign} has the helm.`];
		screen = 'board';
	}

	function nextDice(): readonly [number, number] {
		if (diceQueue.length > 0) {
			const [next, ...rest] = diceQueue;
			diceQueue = rest;
			return next as [number, number];
		}
		return [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)] as const;
	}

	async function handleRoll(): Promise<void> {
		if (!game || animating || game.phase !== 'awaiting-roll') return;
		const gen = generation;
		const playerIndex = game.currentPlayerIndex;
		const player = game.players[playerIndex] as (typeof game.players)[number];
		const rolled = nextDice();

		// Engine settles synchronously; choreography animates toward it.
		const result = rollDiceAndMove(game, () => rolled);
		game = result.state;
		diceValues = rolled;
		animating = true;
		rolling = true;
		log = [...result.events.map((e) => describe(e, player.callsign)), ...log].slice(0, 40);

		const instant = reducedMotion();
		const wait = (ms: number): Promise<void> => (instant ? Promise.resolve() : sleep(ms));

		try {
			if (!instant) await wait(HOP_START_MS);
			if (gen !== generation) return;
			rolling = false;

			const diceTotal = rolled[0] + rolled[1];
			for (let step = 0; step < result.path.length; step++) {
				if (gen !== generation) return;
				// Warp destination is the single step appended after the dice steps.
				// Its WARP_MS beat replaces the hop wait (the warp IS the travel).
				const isWarpStep = step === diceTotal && result.path.length > diceTotal;
				if (isWarpStep && !instant) await wait(WARP_MS);
				if (gen !== generation) return;
				hoppingPlayerId = player.id;
				displayPositions = displayPositions.map((p, i) => (i === playerIndex ? (result.path[step] as number) : p));
				if (!isWarpStep && !instant) await wait(HOP_MS);
				hoppingPlayerId = null;
			}
			const trappedNow = result.events.some((e) => e.type === 'black-hole-trapped');
			if (trappedNow && !instant) await wait(CAPTURE_MS);
			else if (!instant) await wait(ARRIVAL_MS);
		} finally {
			if (gen === generation) {
				hoppingPlayerId = null;
				rolling = false;
				animating = false;
				displayPositions = result.state.players.map((p) => p.position);
			}
		}
	}

	function handleEndTurn(): void {
		if (!game || animating || game.phase !== 'awaiting-end-turn') return;
		game = endTurn(game);
		displayPositions = game.players.map((p) => p.position);
		log = [`${game.players[game.currentPlayerIndex]?.callsign} has the helm.`, ...log].slice(0, 40);
	}

	function handlePayEscape(): void {
		if (!game || animating || game.phase !== 'awaiting-roll') return;
		const player = game.players[game.currentPlayerIndex] as (typeof game.players)[number];
		game = escapeBlackHoleByPayment(game);
		log = [`${player.callsign} paid 50 CR thruster fuel and cleared the Event Horizon.`, ...log].slice(0, 40);
	}

	function handleNewGame(): void {
		generation++;
		animating = false;
		rolling = false;
		hoppingPlayerId = null;
		game = null;
		screen = 'setup';
	}
</script>

{#if screen === 'setup'}
	<SetupScreen onLaunch={launch} />
{:else if game}
	<main class="flex h-dvh flex-col overflow-hidden p-2 sm:p-3">
		<Board
			{game}
			{displayPositions}
			{animating}
			{hoppingPlayerId}
		>
			{#snippet deck(deckGame: GameState)}
				<CommandDeck
					game={deckGame}
					{diceValues}
					{rolling}
					{animating}
					{log}
					onRoll={() => void handleRoll()}
					onEndTurn={handleEndTurn}
					onPayEscape={handlePayEscape}
					onNewGame={handleNewGame}
				/>
			{/snippet}
		</Board>
	</main>
{/if}
