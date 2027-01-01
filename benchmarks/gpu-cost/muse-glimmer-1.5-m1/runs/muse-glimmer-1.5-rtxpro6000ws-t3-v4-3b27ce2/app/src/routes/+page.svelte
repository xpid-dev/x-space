<script lang="ts">
	import Board from '$lib/components/board/Board.svelte';
	import CommandDeck from '$lib/components/hud/CommandDeck.svelte';
	import SetupScreen from '$lib/components/SetupScreen.svelte';
	import {
		CAPTURE_MS,
		DICE_SETTLE_MS,
		DICE_TUMBLE_MS,
		stepDelayMs,
		trailingBeatMs,
	} from '$lib/choreography';
	import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from '$lib/engine/game';
	import type { GameState, LastMove, Player } from '$lib/engine/types';

	let screen = $state<'setup' | 'board'>('setup');
	let game = $state<GameState | null>(null);
	let displayPositions = $state<Record<number, number>>({});
	let diceDisplay = $state<readonly [number, number]>([1, 1]);
	let rolling = $state(false);
	let animating = $state(false);
	let flyingPlayerId = $state<number | null>(null);
	let captureIndex = $state<number | null>(null);
	let log = $state<{ id: number; text: string }[]>([]);
	let logSeq = 0;
	function appendLog(texts: string[]): void {
		log = [...log, ...texts.map((text) => ({ id: logSeq++, text }))];
	}

	let generation = 0;
	let timers: ReturnType<typeof setTimeout>[] = [];
	let rng: (() => number) | null = null;

	function reducedMotion(): boolean {
		return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	}

	function mulberry32(seed: number): () => number {
		let a = seed >>> 0;
		return () => {
			a |= 0;
			a = (a + 0x6d2b79f5) | 0;
			let t = Math.imul(a ^ (a >>> 15), 1 | a);
			t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
			return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
		};
	}

	/** ?dice=3,4,… scripted queue takes precedence; exhaustion falls back to a ?seed= mulberry32 (default 1). */
	function buildRng(): () => number {
		const params = new URLSearchParams(window.location.search);
		const parsedSeed = Number.parseInt(params.get('seed') ?? '', 10);
		const seedRng = mulberry32(Number.isNaN(parsedSeed) ? 1 : parsedSeed);
		const queue = (params.get('dice') ?? '')
			.split(',')
			.map((part) => Number.parseInt(part, 10))
			.filter((d) => d >= 1 && d <= 6);
		let index = 0;
		return () => (index < queue.length ? ((queue[index++] as number) - 1) / 6 : seedRng());
	}

	function cancelChoreography(): void {
		generation += 1;
		for (const t of timers) clearTimeout(t);
		timers = [];
		rolling = false;
		animating = false;
		flyingPlayerId = null;
		captureIndex = null;
	}

	function snapDisplay(state: GameState): void {
		displayPositions = Object.fromEntries(state.players.map((p) => [p.id, p.position]));
	}

	function schedule(gen: number, delay: number, fn: () => void): void {
		timers.push(
			setTimeout(() => {
				if (gen === generation) fn();
			}, delay),
		);
	}

	function describeMove(player: Player, move: LastMove): string[] {
		if (move.paidEscape) return [`${player.hull} burned 50 CR thruster fuel — free of the Event Horizon.`];
		if (move.stayedInBlackHole)
			return [`${player.hull} trapped in the Event Horizon (turn ${player.blackHoleTurns}/3).`];
		const entries: string[] = [];
		if (move.warpedFrom !== null)
			entries.push(
				`${player.hull} warped via ${move.warpedFrom === 7 ? 'Wormhole Alpha' : 'Wormhole Beta'} → Sector ${move.path.at(-1)}`,
			);
		if (move.earthGrants > 0) entries.push(`Earth Flyby: +${move.earthGrants * 200} CR Mission Grant credited`);
		if (move.escaped) entries.push(`${player.hull} escaped the Black Hole`);
		if (move.autoPaid) entries.push(`Auto-pay: 50 CR thruster fuel burned`);
		if (move.trapped) entries.push(`Event Horizon lock — ${player.hull} is trapped`);
		if (entries.length === 0)
			entries.push(`${player.hull} rolled ${move.dice.join(' + ')} → Sector ${move.path.at(-1)}`);
		return entries;
	}

	function handleLaunch(playerCount: 2 | 3 | 4): void {
		cancelChoreography();
		const state = createGame(playerCount);
		game = state;
		rng ??= buildRng();
		diceDisplay = [1, 1];
		log = [{ id: logSeq++, text: `Mission launched · ${playerCount} commanders · fleet on Earth.` }];
		snapDisplay(state);
		screen = 'board';
	}

	function handleRoll(): void {
		if (!game || animating || game.hasRolled) return;
		rng ??= buildRng();
		const playerId = game.currentPlayerIndex;
		const next = rollDiceAndMove(game, rng);
		if (next === game) return;
		const player = next.players[playerId] as Player;
		const move = next.lastMove as LastMove;
		game = next;
		diceDisplay = next.lastRoll as readonly [number, number];
		appendLog(describeMove(player, move));

		if (reducedMotion()) {
			snapDisplay(next);
			return;
		}

		const gen = ++generation;
		animating = true;
		rolling = true;
		let prev: number | null = null;
		schedule(gen, DICE_TUMBLE_MS, () => {
			rolling = false;
			schedule(gen, DICE_SETTLE_MS, () => {
				if (move.path.length === 0) {
					finishFlight(next, gen);
					return;
				}
				flyingPlayerId = playerId;
				let delay = 0;
				for (const dest of move.path) {
					delay += stepDelayMs(prev, dest);
					const target = dest;
					prev = dest;
					schedule(gen, delay, () => {
						displayPositions = { ...displayPositions, [playerId]: target };
					});
				}
				const trailing = trailingBeatMs(move);
				schedule(gen, delay + trailing, () => {
					if (move.trapped && !move.stayedInBlackHole) {
						captureIndex = 14;
						schedule(gen, CAPTURE_MS, () => finishFlight(next, gen));
					} else {
						finishFlight(next, gen);
					}
				});
			});
		});
	}

	function finishFlight(state: GameState, gen: number): void {
		if (gen !== generation) return;
		// Snap to the already-settled engine state; never freeze mid-flight.
		snapDisplay(state);
		flyingPlayerId = null;
		captureIndex = null;
		animating = false;
	}

	function handleEndTurn(): void {
		if (!game) return;
		cancelChoreography();
		const next = endTurn(game);
		game = next;
		snapDisplay(next);
	}

	function handlePayEscape(): void {
		if (!game || animating) return;
		const next = payBlackHoleEscape(game);
		if (next === game) return;
		const player = next.players[next.currentPlayerIndex] as Player;
		game = next;
		appendLog(describeMove(player, next.lastMove as LastMove));
		snapDisplay(next);
	}

	function handleNewGame(): void {
		cancelChoreography();
		game = null;
		log = [];
		screen = 'setup';
	}
</script>

<div data-choreography={animating ? 'animating' : 'idle'}>
	{#if screen === 'setup'}
		<SetupScreen onLaunch={handleLaunch} />
	{:else if game}
		<Board
			{displayPositions}
			players={game.players}
			activePlayerId={game.currentPlayerIndex}
			{flyingPlayerId}
			{captureIndex}
		>
			{#snippet hud()}
				<CommandDeck
					game={game as GameState}
					{diceDisplay}
					{rolling}
					{animating}
					{log}
					onRoll={handleRoll}
					onEndTurn={handleEndTurn}
					onPayEscape={handlePayEscape}
					onNewGame={handleNewGame}
				/>
			{/snippet}
		</Board>
	{/if}
</div>
