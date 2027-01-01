<script lang="ts">
	import Board from '$lib/components/board/Board.svelte';
	import CommandDeck from '$lib/components/hud/CommandDeck.svelte';
	import SetupScreen from '$lib/components/hud/SetupScreen.svelte';
	import { createGame, endTurn, payBlackHoleFuel, rollDiceAndMove } from '$lib/engine/game';
	import { spaceAt } from '$lib/engine/board';
	import type { GameEvent, GameState } from '$lib/engine/types';
	import { diceQueueRng, parseDiceParam } from '$lib/view/dice-queue';

	// Choreography budget (DESIGN-BRIEF §5): worst case 650 + 12×160 + 550 = 3120ms ≤ 3.2s.
	const DICE_MS = 650;
	const STEP_MS = 160;
	const ARRIVAL_MS = 180;
	const WARP_MS = 550;
	const CAPTURE_MS = 500;

	let phase = $state<'setup' | 'board'>('setup');
	let game = $state<GameState | null>(null);
	let visualPositions = $state<Record<number, number>>({});
	let dice = $state<readonly [number, number] | null>(null);
	let rolling = $state(false);
	let busy = $state(false);
	let hoppingPlayerId = $state(-1);
	let warpFlashTiles = $state<number[]>([]);
	let captureFlashTiles = $state<number[]>([]);
	let log = $state<string[]>([]);
	let reducedMotion = $state(false);

	let rng = diceQueueRng([]);
	let generation = 0;

	$effect(() => {
		const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
		const sync = () => (reducedMotion = mq.matches);
		sync();
		mq.addEventListener('change', sync);
		return () => mq.removeEventListener('change', sync);
	});

	$effect(() => () => {
		generation++;
	});

	function wait(ms: number, gen: number): Promise<boolean> {
		const scaled = reducedMotion ? 0 : ms;
		return new Promise((resolve) => {
			if (scaled <= 0) {
				resolve(gen === generation);
				return;
			}
			setTimeout(() => resolve(gen === generation), scaled);
		});
	}

	function logEvent(e: GameEvent, playerName: string): void {
		switch (e.type) {
			case 'earth-grant':
				log = [...log, `Earth Flyby: +${e.amount} CR Mission Grant credited`];
				break;
			case 'warp':
				log = [...log, `${playerName} warped via ${spaceAt(e.from).name} → Sector ${e.to}`];
				break;
			case 'trapped':
				log = [...log, `Event Horizon lock — roll doubles or burn 50 CR thruster fuel`];
				break;
			case 'escaped-doubles':
				log = [...log, `${playerName} rolled doubles — escaping the Event Horizon`];
				break;
			case 'auto-paid':
				log = [...log, `${playerName} auto-burned ${e.amount} CR thruster fuel`];
				break;
			case 'stayed-trapped':
				log = [...log, `${playerName} held in the Event Horizon (${e.turns}/3)`];
				break;
			case 'landed':
				break;
		}
	}

	function launch(playerCount: 2 | 3 | 4): void {
		generation++;
		rng = diceQueueRng(parseDiceParam(new URLSearchParams(window.location.search).get('dice')));
		game = createGame(playerCount);
		visualPositions = Object.fromEntries(game.players.map((p) => [p.id, 0]));
		dice = null;
		log = [`Mission started — ${playerCount} commanders on the ring`];
		phase = 'board';
	}

	async function handleRoll(): Promise<void> {
		if (!game || busy || game.rolledThisTurn) return;
		const gen = generation;
		const result = rollDiceAndMove(game, rng);
		const playerId = game.currentPlayerIndex;
		const playerName = game.players[playerId]?.name ?? 'Commander';
		const [d1, d2] = result.dice;
		if (typeof d1 !== 'number' || typeof d2 !== 'number') return;
		log = [...log, `${playerName} rolled ${d1} + ${d2} = ${d1 + d2}`];
		dice = [d1, d2];
		rolling = true;
		busy = true;

		if (!(await wait(DICE_MS, gen))) return;
		if (gen !== generation) return;
		rolling = false;

		const warpEvents = result.events.filter((e) => e.type === 'warp');
		let previous = visualPositions[playerId] ?? 0;
		for (const tile of result.path) {
			if (gen !== generation) return;
			const isWarp = warpEvents.some((w) => w.to === tile && w.from === previous);
			if (isWarp) {
				warpFlashTiles = [previous, tile];
				visualPositions[playerId] = tile;
				if (!(await wait(WARP_MS, gen))) return;
				warpFlashTiles = [];
			} else {
				hoppingPlayerId = playerId;
				visualPositions[playerId] = tile;
				if (!(await wait(STEP_MS, gen))) return;
				hoppingPlayerId = -1;
			}
			previous = tile;
		}
		if (result.events.some((e) => e.type === 'trapped')) {
			captureFlashTiles = [14];
			if (!(await wait(CAPTURE_MS, gen))) return;
			captureFlashTiles = [];
		}
		if (!(await wait(ARRIVAL_MS, gen))) return;
		if (gen !== generation) return;
		for (const e of result.events) logEvent(e, playerName);
		game = result.state;
		busy = false;
	}

	function handleEndTurn(): void {
		if (!game || busy) return;
		game = endTurn(game);
		visualPositions = Object.fromEntries(game.players.map((p) => [p.id, p.position]));
		dice = null;
	}

	function handlePayFuel(): void {
		if (!game || busy) return;
		const next = payBlackHoleFuel(game);
		if (next !== game) {
			log = [...log, `${game.players[game.currentPlayerIndex]?.name} burned 50 CR thruster fuel — escaping`];
			game = next;
		}
	}

	function handleNewGame(): void {
		generation++;
		busy = false;
		rolling = false;
		phase = 'setup';
	}
</script>

{#snippet deckHud()}
	{#if game}
		<CommandDeck
			{game}
			{dice}
			{rolling}
			{busy}
			{reducedMotion}
			{log}
			onRoll={handleRoll}
			onEndTurn={handleEndTurn}
			onPayFuel={handlePayFuel}
			onNewGame={handleNewGame}
		/>
	{/if}
{/snippet}

{#if phase === 'setup' || !game}
	<SetupScreen onLaunch={launch} />
{:else}
	<div class="game-shell">
		<Board
			players={game.players}
			{visualPositions}
			activePlayerId={game.currentPlayerIndex}
			{hoppingPlayerId}
			{warpFlashTiles}
			{captureFlashTiles}
			hud={deckHud}
		/>
	</div>
{/if}

<style>
	.game-shell {
		height: 100dvh;
		display: flex;
		flex-direction: column;
		overflow: hidden;
	}
	@media (max-width: 1023px) {
		.game-shell {
			height: auto;
			min-height: 100dvh;
			overflow: visible;
		}
	}
</style>
