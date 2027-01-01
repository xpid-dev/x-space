<script lang="ts">
	import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from '$lib/engine/game';
	import type { GameState, PlayerCount, RollOutcome } from '$lib/engine/types';
	import { takeQueuedDice } from '$lib/testSeam';
	import Board from '$lib/components/board/Board.svelte';
	import { computeChoreoTiming, isReducedMotion, wait } from '$lib/components/board/choreography';
	import CommandDeck from '$lib/components/hud/CommandDeck.svelte';
	import SetupScreen from '$lib/components/setup/SetupScreen.svelte';

	let screen: 'setup' | 'board' = $state('setup');
	let game: GameState | null = $state(null);
	let displayPositions: number[] = $state([]);
	let dice: [number, number] = $state([1, 1]);
	let rolling = $state(false);
	let animating = $state(false);
	let highlightIndex = $state(-1);
	let warpIndex = $state(-1);
	let log: string[] = $state([]);
	let generation = 0;
	let destroyed = false;

	function launch(count: PlayerCount) {
		generation += 1;
		game = createGame(count);
		displayPositions = game.players.map(() => 0);
		dice = [1, 1];
		animating = false;
		rolling = false;
		highlightIndex = -1;
		warpIndex = -1;
		log = [`Mission launched — ${count} pilots on the ring. ${game.players[0]?.name ?? ''} has the conn.`];
		screen = 'board';
	}

	function snapToSettled() {
		if (game) displayPositions = game.players.map((p) => p.position);
		highlightIndex = -1;
		warpIndex = -1;
		animating = false;
		rolling = false;
	}

	function resetToSetup() {
		generation += 1;
		snapToSettled();
		game = null;
		screen = 'setup';
	}

	$effect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (event.key === 'Escape' && animating) {
				// Bump only: any in-flight choreography sees generation !== its
				// captured generation and cancels; snap display to settled state.
				generation += 1;
				snapToSettled();
			}
		};
		window.addEventListener('keydown', onKey);
		return () => {
			window.removeEventListener('keydown', onKey);
			destroyed = true;
		};
	});

	function describe(outcome: RollOutcome, playerName: string): string[] {
		const lines: string[] = [];
		for (const event of outcome.events) {
			if (event.type === 'earth-grant') {
				lines.push(`Earth Flyby: +${event.amount} CR Mission Grant credited to ${playerName}`);
			} else if (event.type === 'warp') {
				lines.push(`${playerName} warped via Wormhole ${event.from === 7 ? 'Alpha' : 'Beta'} → Sector ${String(event.to).padStart(2, '0')}`);
			} else if (event.type === 'trapped') {
				lines.push(`Event Horizon lock — ${playerName} is trapped. Roll doubles or burn 50 CR thruster fuel.`);
			} else if (event.type === 'held') {
				lines.push(`${playerName} drifts in the Event Horizon (hold ${event.blackHoleTurns} of 2).`);
			} else {
				lines.push(
					event.via === 'doubles'
						? `${playerName} escaped the Black Hole on doubles!`
						: `${playerName} escaped the Black Hole for ${event.cost} CR of fuel.`,
				);
			}
		}
		if (lines.length === 0) {
			lines.push(`${playerName} moved ${outcome.dice[0] + outcome.dice[1]} sectors to ${String(outcome.path.at(-1) ?? 0).padStart(2, '0')}.`);
		}
		return lines;
	}

	async function handleRoll() {
		if (!game || animating) return;
		const current = game;
		const actor = current.players[current.currentPlayerIndex];
		if (!actor) return;
		const queued = takeQueuedDice();
		const { state: settled, outcome } = queued
			? rollDiceAndMove(current, queued)
			: rollDiceAndMove(current, undefined, Math.random);
		// Engine settles synchronously; the view animates toward it.
		game = settled;
		dice = outcome.dice;
		const myGeneration = generation;
		const isCancelled = () => destroyed || generation !== myGeneration;
		const playerId = actor.id;

		if (isReducedMotion()) {
			snapToSettled();
			log = [...log, ...describe(outcome, actor.name)];
			return;
		}

		animating = true;
		rolling = true;
		const hasSpecial = Boolean(outcome.warp) || outcome.events.some((e) => e.type === 'trapped');
		const timing = computeChoreoTiming(outcome.path.length, hasSpecial);
		try {
			await wait(timing.diceMs, isCancelled);
			rolling = false;
			await wait(timing.settleMs, isCancelled);
			for (const step of outcome.path) {
				displayPositions = displayPositions.map((pos, i) => (i === playerId ? step : pos));
				highlightIndex = step;
				await wait(timing.stepMs, isCancelled);
			}
			if (outcome.warp) {
				warpIndex = outcome.warp.from;
				await wait(timing.specialMs, isCancelled);
				displayPositions = displayPositions.map((pos, i) => (i === playerId ? outcome.warp?.to ?? pos : pos));
				highlightIndex = outcome.warp.to;
				warpIndex = -1;
			} else if (outcome.events.some((e) => e.type === 'trapped')) {
				await wait(timing.specialMs, isCancelled);
			}
			await wait(timing.arrivalMs, isCancelled);
			snapToSettled();
		} catch (err) {
			// Cancelled (reset / Escape / unmount). Every generation bump site
			// already snaps displayPositions to the settled state, so do not
			// touch it here — a stale loop must never overwrite a newer roll.
			if (!(err instanceof Error && err.message === 'cancelled')) throw err;
		} finally {
			if (!destroyed && myGeneration === generation) {
				animating = false;
				rolling = false;
			}
			log = [...log, ...describe(outcome, actor.name)];
		}
	}

	function handleEndTurn() {
		if (!game || animating) return;
		const actor = game.players[game.currentPlayerIndex];
		game = endTurn(game);
		const next = game.players[game.currentPlayerIndex];
		if (actor && next) log = [...log, `Turn handoff — ${next.name} has the conn.`];
	}

	function handlePayFuel() {
		if (!game || animating) return;
		const before = game;
		const after = payBlackHoleEscape(game);
		if (after !== before) {
			game = after;
			const actor = after.players[after.currentPlayerIndex];
			log = [...log, `${actor?.name ?? 'Pilot'} burned 50 CR thruster fuel to escape the Black Hole.`];
		}
	}
</script>

{#if screen === 'setup'}
	<SetupScreen onLaunch={launch} />
{:else if game}
	<main class="flex h-dvh min-h-0 w-full flex-col overflow-hidden p-2 sm:p-3">
		<header class="mb-2 flex items-center justify-between gap-2 px-1">
			<p class="text-sm font-bold tracking-[0.22em] sm:text-base">SPACE MONOPOLY</p>
			<p class="hidden font-mono text-[10px] uppercase tracking-[0.2em] text-micro-foreground min-[480px]:block">
				28 sectors · hotseat · round {game.round}
			</p>
		</header>
		<div class="min-h-0 flex-1">
			<Board
				players={game.players}
				{displayPositions}
				{highlightIndex}
				{warpIndex}
			>
				{#snippet deck()}
					{#if game}
						<CommandDeck
							{game}
							{dice}
							{rolling}
							{animating}
							{log}
							onRoll={handleRoll}
							onEndTurn={handleEndTurn}
							onPayFuel={handlePayFuel}
							onNewGame={resetToSetup}
						/>
					{/if}
				{/snippet}
			</Board>
		</div>
	</main>
{/if}
