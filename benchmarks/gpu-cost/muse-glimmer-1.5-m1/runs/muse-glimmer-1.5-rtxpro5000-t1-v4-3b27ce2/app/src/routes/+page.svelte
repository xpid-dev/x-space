<script lang="ts">
	import Board from '$lib/components/board/Board.svelte';
	import CommandDeck from '$lib/components/hud/CommandDeck.svelte';
	import SetupScreen from '$lib/components/SetupScreen.svelte';
	import { planChoreography } from '$lib/choreography';
	import { parseDiceQueue, rngFromQueue, type DiceQueue } from '$lib/diceQueue';
	import { describeEvents, type DispatchEntry } from '$lib/dispatch';
	import { canPayBlackHoleEscape, createGame, currentPlayer, endTurn, escapeBlackHoleByPayment, rollDiceAndMove } from '$lib/engine/game';
	import type { GameState, Player, PlayerCount, RollEvent } from '$lib/engine/types';

	let screen: 'setup' | 'board' = $state('setup');
	let game: GameState | null = $state(null);
	let displayPositions: Record<number, number> = $state({});
	let dice: [number, number] | null = $state(null);
	let tumbling = $state(false);
	let animating = $state(false);
	let hoppingPlayerId: number | null = $state(null);
	let warpingPlayerId: number | null = $state(null);
	let fx: Record<number, string> | null = $state(null);
	let log: DispatchEntry[] = $state([]);
	let logId = 0;
	let generation = 0;
	let reducedMotion = $state(false);
	let compact = $state(false);

	let diceQueue: DiceQueue = { pairs: [], nextIndex: 0 };

	function readQueueFromUrl() {
		diceQueue = { pairs: parseDiceQueue(new URLSearchParams(window.location.search).get('dice')), nextIndex: 0 };
	}

	function sleep(ms: number): Promise<void> {
		if (ms <= 0) return Promise.resolve();
		return new Promise((resolve) => setTimeout(resolve, ms));
	}

	function appendLog(player: Player, events: RollEvent[]) {
		for (const text of describeEvents(player, events)) {
			const tone: DispatchEntry['tone'] = events.some((e) => e.type === 'earth-grant')
				? 'grant'
				: events.some((e) => e.type === 'wormhole')
					? 'warp'
					: events.some((e) => e.type === 'black-hole-trap' || e.type === 'black-hole-stay')
						? 'danger'
						: events.some((e) => e.type === 'black-hole-auto-pay' || e.type === 'black-hole-payment')
							? 'payment'
							: 'info';
			logId += 1;
			log = [...log.slice(-49), { id: logId, text, tone }];
		}
	}

	function syncDisplay() {
		if (!game) return;
		displayPositions = Object.fromEntries(game.players.map((p) => [p.id, p.position]));
	}

	function handleLaunch(count: PlayerCount) {
		generation += 1;
		readQueueFromUrl();
		game = createGame(count);
		syncDisplay();
		dice = null;
		log = [];
		logId = 0;
		animating = false;
		screen = 'board';
	}

	async function handleRoll() {
		if (!game || animating || game.hasRolled) return;
		const gen = generation;
		const player = currentPlayer(game);
		// Engine settles synchronously; choreography animates toward it.
		const settled = rollDiceAndMove(game, rngFromQueue(diceQueue));
		if (settled === game) return;
		game = settled;
		const lastRoll = settled.lastRoll;
		if (!lastRoll) return;
		dice = lastRoll.dice;
		animating = true;
		const warp = lastRoll.events.find(
			(e): e is Extract<RollEvent, { type: 'wormhole' }> => e.type === 'wormhole',
		);
		const trap = lastRoll.events.find(
			(e): e is Extract<RollEvent, { type: 'black-hole-trap' }> => e.type === 'black-hole-trap',
		);
		const plan = planChoreography({
			steps: lastRoll.path.length,
			hasWarp: warp !== undefined,
			hasTrap: trap !== undefined,
			reducedMotion,
		});
		tumbling = true;
		await sleep(plan.diceMs + plan.settleMs);
		if (gen !== generation) return;
		tumbling = false;
		if (lastRoll.events.some((e) => e.type === 'earth-grant')) fx = { 0: 'earth' };
		for (const step of lastRoll.path) {
			displayPositions = { ...displayPositions, [player.id]: step };
			hoppingPlayerId = player.id;
			await sleep(plan.perTileMs);
			if (gen !== generation) return;
			hoppingPlayerId = null;
		}
		if (warp) {
			warpingPlayerId = player.id;
			displayPositions = { ...displayPositions, [player.id]: warp.to };
			fx = { [warp.from]: 'warp', [warp.to]: 'warp' };
			await sleep(plan.warpMs);
			if (gen !== generation) return;
			warpingPlayerId = null;
		}
		if (trap) {
			fx = { 14: 'trap' };
			await sleep(plan.trapMs);
			if (gen !== generation) return;
		}
		fx = null;
		await sleep(plan.arrivalMs);
		if (gen !== generation) return;
		syncDisplay();
		animating = false;
		appendLog(player, lastRoll.events);
	}

	function handleEndTurn() {
		if (!game || animating) return;
		game = endTurn(game);
		syncDisplay();
	}

	function handlePay() {
		if (!game || animating || !canPayBlackHoleEscape(game)) return;
		const player = currentPlayer(game);
		const settled = escapeBlackHoleByPayment(game);
		if (settled === game) return;
		game = settled;
		if (settled.lastRoll) appendLog(player, settled.lastRoll.events);
	}

	function handleNewGame() {
		generation += 1;
		screen = 'setup';
		game = null;
		animating = false;
	}

	$effect(() => {
		const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
		const update = () => (reducedMotion = mq.matches);
		update();
		mq.addEventListener('change', update);
		return () => mq.removeEventListener('change', update);
	});

	$effect(() => {
		const mq = window.matchMedia('(max-width: 639px)');
		const update = () => (compact = mq.matches);
		update();
		mq.addEventListener('change', update);
		return () => mq.removeEventListener('change', update);
	});
</script>

{#snippet hud()}
	{#if game}
		<CommandDeck
			state={game}
			{dice}
			{tumbling}
			{reducedMotion}
			busy={animating}
			canPay={canPayBlackHoleEscape(game)}
			{log}
			onRoll={handleRoll}
			onEndTurn={handleEndTurn}
			onPay={handlePay}
			onNewGame={handleNewGame}
		/>
	{/if}
{/snippet}

{#if screen === 'setup'}
	<SetupScreen onLaunch={handleLaunch} />
{:else if game}
	{#if compact}
		<div class="flex min-h-dvh w-full flex-col gap-2 p-1.5 sm:p-2">
			<div class="h-[66dvh] shrink-0">
				<Board
					players={game.players}
					{displayPositions}
					activePlayerId={game.currentPlayerIndex}
					{animating}
					{hoppingPlayerId}
					{warpingPlayerId}
					{fx}
					centerHud={false}
					hud={hud}
				/>
			</div>
			<div class="min-h-0 flex-1">
				{@render hud()}
			</div>
		</div>
	{:else}
		<div class="h-dvh w-full overflow-hidden p-2 sm:p-3">
			<Board
				players={game.players}
				{displayPositions}
				activePlayerId={game.currentPlayerIndex}
				{animating}
				{hoppingPlayerId}
				{warpingPlayerId}
				{fx}
				hud={hud}
			/>
		</div>
	{/if}
{/if}
