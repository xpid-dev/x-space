<script lang="ts">
	import Board from '$lib/components/board/Board.svelte';
	import CommandDeck from '$lib/components/hud/CommandDeck.svelte';
	import SetupScreen from '$lib/components/hud/SetupScreen.svelte';
	import {
		ARRIVAL_MS,
		DICE_HOLD_MS,
		DICE_TUMBLE_MS,
		parseDiceQueue,
		stepDurationMs,
		WARP_OR_CAPTURE_MS,
	} from '$lib/choreography';
	import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from '$lib/engine/game';
	import type { GameState, MoveTrace } from '$lib/engine/types';

	let screen: 'setup' | 'game' = $state('setup');
	let game: GameState = $state(createGame(2));
	let displayPositions: number[] = $state([]);
	let displayDice: [number, number] | null = $state(null);
	let rolling = $state(false);
	let animating = $state(false);
	let settled = $state(true);
	let flyingPlayerId: number | null = $state(null);
	let grantNotice = $state(false);

	let diceQueue: [number, number][] = $state(
		typeof window === 'undefined' ? [] : parseDiceQueue(window.location.search),
	);
	let reducedMotion = $state(false);
	let timers: ReturnType<typeof setTimeout>[] = [];
	let generation = 0;

	$effect(() => {
		const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
		const update = () => (reducedMotion = mq.matches);
		update();
		mq.addEventListener('change', update);
		return () => mq.removeEventListener('change', update);
	});

	$effect(() => {
		return () => {
			generation++;
			timers.forEach(clearTimeout);
		};
	});

	function nextRoll(): [number, number] {
		const queued = diceQueue.shift();
		if (queued) return queued;
		return [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];
	}

	function schedule(gen: number, fn: () => void, ms: number) {
		const id = setTimeout(() => {
			if (gen === generation) fn();
		}, ms);
		timers.push(id);
	}

	function launch(playerCount: number) {
		generation++;
		timers.forEach(clearTimeout);
		timers = [];
		game = createGame(playerCount);
		displayPositions = game.players.map(() => 0);
		displayDice = null;
		grantNotice = false;
		settled = true;
		animating = false;
		rolling = false;
		flyingPlayerId = null;
		screen = 'game';
	}

	function choreograph(move: MoveTrace) {
		const gen = generation;
		const special = move.warpedTo !== undefined || move.trapped;
		const applyFinal = () => {
			displayPositions = game.players.map((p) => p.position);
			flyingPlayerId = null;
			animating = false;
			settled = true;
		};
		if (reducedMotion) {
			displayDice = move.dice;
			applyFinal();
			grantNotice = move.earthGrant;
			return;
		}
		animating = true;
		settled = false;
		rolling = true;
		displayDice = null;
		schedule(gen, () => {
			displayDice = move.dice;
			rolling = false;
			// Step-by-step flight.
			let elapsed = DICE_HOLD_MS;
			const perStep = stepDurationMs(move.steps.length, special);
			move.steps.forEach((pos) => {
				schedule(gen, () => {
					flyingPlayerId = move.playerId;
					displayPositions = displayPositions.map((_, id) => (id === move.playerId ? pos : _));
				}, elapsed);
				elapsed += perStep;
			});
			if (move.steps.length === 0) {
				schedule(gen, () => (flyingPlayerId = move.playerId), DICE_HOLD_MS);
			}
			if (special) {
				schedule(gen, () => {
					applyFinal();
					grantNotice = move.earthGrant;
				}, elapsed + WARP_OR_CAPTURE_MS);
			} else {
				schedule(gen, () => {
					applyFinal();
					grantNotice = move.earthGrant;
				}, elapsed + ARRIVAL_MS);
			}
		}, DICE_TUMBLE_MS);
	}

	function handleRoll() {
		if (animating || game.hasRolled) return;
		const next = rollDiceAndMove(game, nextRoll);
		if (next === game) return;
		game = next;
		if (next.lastMove) choreograph(next.lastMove);
	}

	function handleEndTurn() {
		if (animating) return;
		game = endTurn(game);
		displayPositions = game.players.map((p) => p.position);
		grantNotice = false;
		settled = true;
		flyingPlayerId = null;
	}

	function handlePayEscape() {
		if (animating) return;
		game = payBlackHoleEscape(game);
	}

	function handleNewGame() {
		generation++;
		timers.forEach(clearTimeout);
		timers = [];
		animating = false;
		rolling = false;
		flyingPlayerId = null;
		grantNotice = false;
		screen = 'setup';
	}
</script>

{#if screen === 'setup'}
	<SetupScreen onLaunch={launch} />
{:else}
	<div class="flex h-dvh w-full flex-col overflow-hidden">
		<header class="flex shrink-0 items-center justify-between border-b border-border px-3 py-1.5">
			<h1 class="text-sm font-bold tracking-[0.2em]">SPACE MONOPOLY</h1>
			<p class="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
				Turn {game.currentPlayerIndex + 1} of {game.players.length} · {game.players[game.currentPlayerIndex]?.callsign}
			</p>
		</header>
		<div class="min-h-0 flex-1 p-2">
			<Board {game} {displayPositions} {settled} {flyingPlayerId}>
				{#snippet hud()}
					<CommandDeck
						{game}
						dice={displayDice}
						{rolling}
						{animating}
						{grantNotice}
						onRoll={handleRoll}
						onEndTurn={handleEndTurn}
						onPayEscape={handlePayEscape}
						onNewGame={handleNewGame}
					/>
				{/snippet}
			</Board>
		</div>
	</div>
{/if}
