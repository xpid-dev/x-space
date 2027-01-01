<script lang="ts">
	import Board from '$lib/components/board/Board.svelte';
	import CommandDeck from '$lib/components/hud/CommandDeck.svelte';
	import SetupScreen from '$lib/components/setup/SetupScreen.svelte';
	import { BOARD } from '$lib/engine/board';
	import { createGame, endTurn, payBlackHoleFuel, rollDiceAndMove } from '$lib/engine/game';
	import type { GameState, MoveTrace } from '$lib/engine/types';
	import { onDestroy, onMount } from 'svelte';

	type Screen = 'setup' | 'board';

	let screen = $state<Screen>('setup');
	let game = $state<GameState | null>(null);
	let busy = $state(false);
	let rolling = $state(false);
	let diceValues = $state<readonly [number, number] | null>(null);
	let displayPositions = $state<Record<number, number>>({});
	let fxSpace = $state<number | null>(null);
	let fxKind = $state<'warp' | 'capture' | 'earth'>('warp');
	let log = $state<string[]>([]);

	// Deterministic test seam: ?dice=1,2,3,4,… (pairs consumed in order, then
	// ?seed= mulberry32, then Math.random). View-layer only; engine stays pure.
	let diceQueue: number[] = [];
	let seedRng: (() => number) | null = null;
	let generation = 0;
	const timers: ReturnType<typeof setTimeout>[] = [];

	function later(ms: number, fn: () => void, gen: number) {
		timers.push(
			setTimeout(() => {
				if (gen === generation) fn();
			}, ms),
		);
	}
	function clearTimers() {
		for (const t of timers) clearTimeout(t);
		timers.length = 0;
	}
	function prefersReducedMotion(): boolean {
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

	onMount(() => {
		const params = new URLSearchParams(window.location.search);
		const raw = params.get('dice');
		if (raw) {
			for (const part of raw.split(',')) {
				const value = Number(part);
				if (Number.isInteger(value) && value >= 1 && value <= 6) diceQueue.push(value);
			}
		}
		const seed = params.get('seed');
		if (seed && Number.isInteger(Number(seed))) seedRng = mulberry32(Number(seed));
	});

	onDestroy(() => {
		generation++;
		clearTimers();
	});

	function nextDice(): readonly [number, number] {
		if (diceQueue.length >= 2) {
			const first = diceQueue.shift();
			const second = diceQueue.shift();
			if (first === undefined || second === undefined) return [1, 1] as const;
			return [first, second] as const;
		}
		if (seedRng) {
			const rng = seedRng;
			return [1 + Math.floor(rng() * 6), 1 + Math.floor(rng() * 6)] as const;
		}
		return [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)] as const;
	}

	function launch(playerCount: 2 | 3 | 4) {
		generation++;
		clearTimers();
		game = createGame(playerCount);
		displayPositions = Object.fromEntries(game.players.map((p) => [p.id, 0]));
		diceValues = null;
		busy = false;
		log = [`Mission launched — ${playerCount} commanders. ${game.players[0]?.name} has the helm.`];
		screen = 'board';
	}

	function newGame() {
		generation++;
		clearTimers();
		busy = false;
		rolling = false;
		fxSpace = null;
		screen = 'setup';
		game = null;
	}

	function describe(trace: MoveTrace, playerName: string): string[] {
		if (trace.trapped && !trace.escaped && !trace.autoPaid) {
			return [`${playerName} rolled ${trace.dice.join(' + ')} — held in the Event Horizon.`];
		}
		const messages: string[] = [];
		if (trace.escaped) messages.push(`${playerName} escaped the Event Horizon on doubles!`);
		if (trace.autoPaid) {
			messages.push(`${playerName} auto-burned 50 CR thruster fuel and slipped the Event Horizon.`);
		} else if (trace.warpedFrom !== null) {
			messages.push(
				`${playerName} warped via ${trace.warpedFrom === 7 ? 'Wormhole Alpha' : 'Wormhole Beta'} → Sector ${String(trace.landing).padStart(2, '0')}`,
			);
		} else {
			messages.push(`${playerName} rolled ${trace.dice.join(' + ')} → Sector ${String(trace.landing).padStart(2, '0')}`);
		}
		if (trace.grantedEarth) messages.push('Earth Flyby: +200 CR Mission Grant credited.');
		if (trace.landing === 14) messages.push('Event Horizon lock — roll doubles or burn 50 CR thruster fuel.');
		return messages;
	}

	function handleRoll() {
		if (!game || busy || game.hasRolled) return;
		const gen = ++generation;
		const playerId = game.currentPlayerIndex;
		const dice = nextDice();
		let next: GameState;
		try {
			next = rollDiceAndMove(game, dice);
		} catch {
			return;
		}
		game = next;
		const trace = next.lastMove;
		if (!trace) return;
		log = [...log, ...describe(trace, next.players[playerId]?.name ?? 'Commander')];
		diceValues = trace.dice;

		if (prefersReducedMotion()) {
			displayPositions = { ...displayPositions, [playerId]: trace.landing };
			return;
		}

		busy = true;
		rolling = true;
		const diceMs = trace.path.length >= 10 ? 650 : 750;
		later(diceMs, () => {
			rolling = false;
			const steps = trace.path.length;
			if (steps === 0) {
				busy = false;
				return;
			}
			const hasSetPiece = trace.warpedFrom !== null || trace.landing === 14;
			const reserve = hasSetPiece ? (steps >= 10 ? 300 : 600) : 0;
			let perTile = Math.floor((3200 - diceMs - 220 - reserve) / steps);
			perTile = Math.max(160, Math.min(190, perTile));
			let elapsed = 0;
			trace.path.forEach((position, i) => {
				const isLast = i === trace.path.length - 1;
				const duration = isLast && hasSetPiece ? reserve : perTile;
				elapsed += duration;
				later(elapsed, () => {
					displayPositions = { ...displayPositions, [playerId]: position };
					if (isLast) {
						if (trace.warpedFrom !== null) {
							fxSpace = trace.landing;
							fxKind = 'warp';
						} else if (trace.landing === 14) {
							fxSpace = 14;
							fxKind = 'capture';
						} else if (trace.grantedEarth) {
							fxSpace = 0;
							fxKind = 'earth';
						}
						later(260, () => {
							fxSpace = null;
							busy = false;
						}, gen);
					}
				}, gen);
			});
		}, gen);
	}

	function handleEndTurn() {
		if (!game || busy || !game.hasRolled) return;
		const next = endTurn(game);
		game = next;
		const nextPlayer = next.players[next.currentPlayerIndex];
		if (nextPlayer) log = [...log, `Helm transferred to ${nextPlayer.name}.`];
	}

	function handlePayFuel() {
		if (!game || busy) return;
		const player = game.players[game.currentPlayerIndex];
		if (!player?.inBlackHole) return;
		const next = payBlackHoleFuel(game);
		if (next !== game) {
			game = next;
			log = [...log, `${player.name} burned 50 CR thruster fuel and slipped the Event Horizon.`];
		}
	}
</script>

{#if screen === 'setup'}
	<SetupScreen onLaunch={launch} />
{:else if game}
	<div class="flex h-dvh flex-col overflow-hidden bg-[var(--background)]">
		<header class="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--border)] px-3 py-2 sm:px-4">
			<div class="flex items-baseline gap-3">
				<h1 class="font-display text-base font-bold tracking-tight sm:text-lg">SPACE MONOPOLY</h1>
				<span class="hidden font-mono text-[10px] tracking-[0.2em] text-[var(--micro-foreground)] sm:inline">
					TACTICAL STAR CHART
				</span>
			</div>
			<span class="font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
				ROUND {game.round} · {game.players.length} COMMANDERS
			</span>
		</header>
		{#snippet deck()}
			{#if game}
			<CommandDeck
				state={game}
				{busy}
				{diceValues}
				{rolling}
				{log}
				onRoll={handleRoll}
				onEndTurn={handleEndTurn}
				onPayFuel={handlePayFuel}
				onNewGame={newGame}
			/>
			{/if}
		{/snippet}
		<Board
			spaces={BOARD}
			players={game.players}
			{displayPositions}
			activePlayerId={game.currentPlayerIndex}
			{fxSpace}
			{fxKind}
			{deck}
		/>
	</div>
{/if}
