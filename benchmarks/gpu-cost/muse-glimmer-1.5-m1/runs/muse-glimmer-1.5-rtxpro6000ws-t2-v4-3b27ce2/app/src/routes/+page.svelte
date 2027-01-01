<script lang="ts">
	import Board from '$lib/components/board/Board.svelte';
	import { parseDiceSeed, prefersReducedMotion, seededRng, TIMING } from '$lib/components/board/choreography';
	import type { Phase } from '$lib/components/hud/phase';
	import SetupScreen from '$lib/components/hud/SetupScreen.svelte';
	import { createGame, endTurn, payBlackHoleFuel, rollDiceAndMove } from '$lib/engine/game';
	import type { GameState, PlayerCount, RollOutcome } from '$lib/engine/types';

	let screen = $state<'setup' | 'board'>('setup');
	let game = $state<GameState | null>(null);
	let phase = $state<Phase>('awaiting-roll');
	let dice = $state<[number, number]>([3, 5]);
	let rolling = $state(false);
	let displayPositions = $state<number[]>([]);
	let hoppingPlayerId = $state<number | null>(null);
	let highlightedIndex = $state<number | null>(null);
	let settled = $state(true);
	let log = $state<string[]>([]);

	let generation = 0;
	const rng = seededRng(parseDiceSeed(typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('dice') : null));

	function wait(ms: number): Promise<void> {
		if (prefersReducedMotion() || ms <= 0) return Promise.resolve();
		return new Promise((resolve) => setTimeout(resolve, ms));
	}

	function describe(outcome: RollOutcome): string[] {
		const lines: string[] = [];
		for (const event of outcome.events) {
			if (event.type === 'earth-grant') lines.push('Earth Flyby: +200 CR Mission Grant credited');
			if (event.type === 'warp')
				lines.push(`Warped via Wormhole ${event.from === 7 ? 'Alpha' : 'Beta'} → Sector ${event.to}`);
			if (event.type === 'black-hole-trap') lines.push('Event Horizon lock — roll doubles or burn 50 CR thruster fuel');
			if (event.type === 'black-hole-escape')
				lines.push(event.method === 'doubles' ? 'Doubles escape from the Black Hole' : 'Auto fuel burn: 50 CR — freed from the Black Hole');
		}
		if (lines.length === 0) lines.push(`Landed on sector ${outcome.path.at(-1) ?? outcome.dice[0] + outcome.dice[1]}`);
		return lines;
	}

	async function doRoll() {
		if (!game || phase !== 'awaiting-roll') return;
		const gen = ++generation;
		const current = game;
		const outcome = rollDiceAndMove(current, rng);
		const playerId = current.currentPlayerIndex;
		const stale = () => gen !== generation || screen !== 'board';

		phase = 'animating';
		settled = false;
		rolling = true;
		await wait(TIMING.diceTumble);
		if (stale()) return;
		dice = outcome.dice;
		rolling = false;
		await wait(TIMING.diceSettle);
		if (stale()) return;

		const hasWarp = outcome.events.some((e) => e.type === 'warp');
		const hasTrap = outcome.events.some((e) => e.type === 'black-hole-trap');
		for (const [stepIndex, step] of outcome.path.entries()) {
			displayPositions = displayPositions.map((pos, i) => (i === playerId ? step : pos));
			hoppingPlayerId = playerId;
			highlightedIndex = step;
			const isWarpDest = hasWarp && stepIndex === outcome.path.length - 1;
			await wait(isWarpDest ? TIMING.warpHop : TIMING.step);
			if (stale()) return;
			hoppingPlayerId = null;
		}
		if (hasTrap) await wait(TIMING.capture);
		else if (!hasWarp) await wait(TIMING.arrival);
		if (stale()) return;

		hoppingPlayerId = null;
		highlightedIndex = null;
		game = outcome.state;
		log = [...log, ...describe(outcome)];
		phase = 'awaiting-end-turn';
		settled = true;
	}

	function doEndTurn() {
		if (!game || phase !== 'awaiting-end-turn') return;
		game = endTurn(game);
		displayPositions = game.players.map((p) => p.position);
		phase = 'awaiting-roll';
	}

	function doPayFuel() {
		if (!game || phase !== 'awaiting-roll') return;
		const freed = payBlackHoleFuel(game);
		if (!freed) return;
		game = freed;
		log = [...log, 'Thruster fuel burn: 50 CR — freed from the Black Hole'];
	}

	function launch(count: PlayerCount) {
		generation += 1;
		game = createGame(count);
		displayPositions = game.players.map((p) => p.position);
		dice = [3, 5];
		phase = 'awaiting-roll';
		settled = true;
		rolling = false;
		log = [`Mission launched — ${count} commanders aboard`];
		screen = 'board';
	}

	function newGame() {
		generation += 1;
		screen = 'setup';
		game = null;
		displayPositions = [];
		phase = 'awaiting-roll';
		rolling = false;
		settled = true;
		log = [];
	}
</script>

{#if screen === 'setup'}
	<SetupScreen onLaunch={launch} />
{:else if game}
	<Board
		game={game}
		{displayPositions}
		{hoppingPlayerId}
		{highlightedIndex}
		{settled}
		{phase}
		{dice}
		{rolling}
		{log}
		onRoll={doRoll}
		onEndTurn={doEndTurn}
		onPayFuel={doPayFuel}
		onNewGame={newGame}
	/>
{/if}

<style>
	:global(body) {
		background: var(--background);
	}
</style>
