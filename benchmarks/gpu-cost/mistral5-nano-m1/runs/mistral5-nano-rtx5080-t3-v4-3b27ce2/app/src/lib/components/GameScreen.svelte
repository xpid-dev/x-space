<script lang="ts">
	import { onDestroy, untrack } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import { MediaQuery } from 'svelte/reactivity';
	import Board from './board/Board.svelte';
	import {
		ARRIVAL_MS,
		EARTH_FLYBY_MS,
		HOP_MS,
		MotionClock,
		TUMBLE_MS,
		planRollMotion,
		type EarthFlyby,
		type Hop,
		type MotionEffect,
		type SpecialMotion,
	} from './board/choreography';
	import CommandDeck from './hud/CommandDeck.svelte';
	import {
		BLACK_HOLE_FUEL_COST,
		BOARD_SIZE,
		createGame,
		EARTH_GRANT,
		endTurn,
		getActivePlayer,
		payBlackHoleFuel,
		rollDiceAndMove,
	} from '$lib/engine/game';
	import type { Die, DiceRoll, GameState, LastMove, Player, PlayerCount } from '$lib/engine/types';

	let {
		playerCount,
		initialDice,
		onExit,
	}: {
		playerCount: PlayerCount;
		initialDice: readonly DiceRoll[];
		onExit: () => void;
	} = $props();

	const mobileQuery = new MediaQuery('(max-width: 600px)', false);
	const tabletQuery = new MediaQuery('(max-width: 900px)', false);
	let layout: 'desktop' | 'tablet' | 'mobile' = $derived(
		mobileQuery.current ? 'mobile' : tabletQuery.current ? 'tablet' : 'desktop',
	);
	let game = $state<GameState>(untrack(() => createGame(playerCount)));
	let displayPlayers = $state<readonly Player[]>(untrack(() => game.players));
	let queuedDice = $state<DiceRoll[]>(untrack(() => [...initialDice]));
	let rolling = $state(false);
	let busy = $state(false);
	let hop = $state<Hop | null>(null);
	let specialMotion = $state<SpecialMotion | null>(null);
	let motionEffect = $state<MotionEffect>('none');
	let effectSpace = $state<number | null>(null);
	let earthFlyby = $state<EarthFlyby | null>(null);
	let earthSequence = 0;
	let dispatch = $state<string[]>(['Mission launch confirmed. Awaiting flight computer.']);
	let activePlayer = $derived.by(() => {
		const settled = getActivePlayer(game);
		return displayPlayers.find((player) => player.id === settled.id) ?? settled;
	});
	let motionClock: MotionClock | null = null;
	let hopSequence = 0;

	function randomDie(): Die {
		return (Math.floor(Math.random() * 6) + 1) as Die;
	}

	function takeDice(): DiceRoll {
		const queued = queuedDice.shift();
		return queued ?? { a: randomDie(), b: randomDie() };
	}

	function pushLog(message: string): void {
		dispatch = [message, ...dispatch].slice(0, 8);
	}

	function showEffect(effect: MotionEffect, space: number): void {
		motionEffect = effect;
		effectSpace = space;
	}

	function clearEffect(): void {
		motionEffect = 'none';
		effectSpace = null;
	}

	function clearEarth(): void {
		earthFlyby = null;
	}

	function showEarth(clock: MotionClock): void {
		const id = ++earthSequence;
		earthFlyby = { id, amount: EARTH_GRANT };
		clock.later(EARTH_FLYBY_MS, () => {
			if (earthFlyby?.id === id) clearEarth();
		});
	}

	function laterOrNow(clock: MotionClock, delay: number, callback: () => void): void {
		if (delay <= 0) callback();
		else clock.later(delay, callback);
	}

	function moveDisplayedShip(playerId: number, position: number): void {
		displayPlayers = displayPlayers.map((player) =>
			player.id === playerId ? { ...player, position } : player,
		);
	}

	function describeMove(move: LastMove, playerName: string): string[] {
		const messages: string[] = [];
		if (move.dice) {
			messages.push(`${playerName} rolled ${move.dice.a} + ${move.dice.b} = ${move.dice.a + move.dice.b}`);
		}
		if (move.earthGrants > 0) {
			messages.push(`Earth Flyby: +${move.earthGrants * EARTH_GRANT} CR Mission Grant credited`);
		}
		switch (move.kind) {
			case 'wormhole':
				messages.push(`${playerName} warped through the linked gate → Sector ${String(move.destination).padStart(2, '0')}`);
				break;
			case 'black-hole-capture':
				messages.push(`Event Horizon lock — roll doubles or burn ${BLACK_HOLE_FUEL_COST} CR thruster fuel`);
				break;
			case 'black-hole-wait':
				messages.push('Gravity lock holds — no movement this turn');
				break;
			case 'fuel-escape':
				messages.push(`${playerName} burned thruster fuel — Event Horizon released`);
				break;
			case 'normal':
				messages.push(`Arrived at Sector ${String(move.destination).padStart(2, '0')}`);
				break;
		}
		return messages;
	}

	function finish(
		clock: MotionClock,
		keepEffect = false,
		move?: LastMove,
		playerName?: string,
	): void {
		if (motionClock !== clock) return;
		clock.cancel();
		busy = false;
		rolling = false;
		hop = null;
		specialMotion = null;
		motionClock = null;
		if (move && playerName) {
			dispatch = [...describeMove(move, playerName).reverse(), ...dispatch].slice(0, 8);
		}
		if (!keepEffect) clearEffect();
	}

	function startMotion(
		after: GameState,
		before: GameState,
		move: LastMove,
		clock: MotionClock,
	): void {
		const player = getActivePlayer(before);
		const playerId = player.id;
		const playerName = player.name;
		const timeline = planRollMotion(move);
		const persistentEffect =
			move.kind === 'black-hole-capture' || move.kind === 'black-hole-wait';

		rolling = true;
		laterOrNow(clock, TUMBLE_MS, () => {
			rolling = false;
		});

		for (const event of timeline.hops) {
			laterOrNow(clock, event.atMs, () => {
				hop = {
					playerId,
					from: event.from,
					to: event.to,
					sequence: ++hopSequence,
					duration: HOP_MS,
					kind: 'hop',
				};
				moveDisplayedShip(playerId, event.to);
			});
		}

		const special = timeline.special;
		if (special) {
			laterOrNow(clock, special.atMs, () => {
				specialMotion = {
					playerId,
					sequence: ++hopSequence,
					duration: special.durationMs,
					kind: special.kind,
					from: special.from,
					to: special.to,
					path: special.path,
				};
				hop =
					special.kind === 'warp'
						? {
								playerId,
								from: special.from,
								to: special.to,
								sequence: ++hopSequence,
								duration: special.durationMs,
								kind: 'warp',
							}
						: null;
				showEffect(special.kind === 'warp' ? 'wormhole' : 'black-hole', special.space);
			});
			for (const step of timeline.warpSteps) {
				laterOrNow(clock, step.atMs, () => moveDisplayedShip(playerId, step.space));
			}
			if (special.kind === 'warp') {
				const exitAt = special.atMs + special.durationMs - ARRIVAL_MS;
				laterOrNow(clock, exitAt, () => showEffect('wormhole-exit', special.to));
			}
		}

		for (const earth of timeline.earthFlybys) {
			laterOrNow(clock, earth.atMs, () => showEarth(clock));
		}
		laterOrNow(clock, timeline.motionEndMs, () => {
			displayPlayers = after.players;
			hop = null;
			specialMotion = null;
			if (move.kind === 'black-hole-wait') showEffect('black-hole-wait', 14);
		});
		laterOrNow(clock, timeline.endMs, () =>
			finish(clock, persistentEffect, move, playerName),
		);
	}

	function roll(): void {
		if (busy || game.phase !== 'rolling') return;
		const before = game;
		let after: GameState;
		try {
			after = rollDiceAndMove(before, takeDice());
		} catch (error) {
			pushLog(error instanceof Error ? error.message : 'Flight computer rejected the roll');
			return;
		}
		const move = after.lastMove;
		if (!move) return;
		const playerName = getActivePlayer(before).name;
		game = after;
		displayPlayers = before.players;
		busy = true;
		hop = null;
		specialMotion = null;
		clearEffect();

		if (prefersReducedMotion.current) {
			displayPlayers = after.players;
			busy = false;
			dispatch = [...describeMove(move, playerName).reverse(), ...dispatch].slice(0, 8);
			if (move.kind === 'black-hole-capture') showEffect('black-hole', 14);
			if (move.kind === 'black-hole-wait') showEffect('black-hole-wait', 14);
			return;
		}

		const clock = new MotionClock();
		motionClock = clock;
		startMotion(after, before, move, clock);
	}

	function finishTurn(): void {
		if (busy || game.phase !== 'escape') return;
		motionClock?.cancel();
		motionClock = null;
		game = endTurn(game);
		displayPlayers = game.players;
		hop = null;
		specialMotion = null;
		clearEffect();
		pushLog(`${getActivePlayer(game).name} has the conn — round ${game.round}`);
	}

	function burnFuel(): void {
		if (busy) return;
		try {
			const next = payBlackHoleFuel(game);
			game = next;
			displayPlayers = next.players;
			hop = null;
			specialMotion = null;
			clearEffect();
			pushLog('Thruster fuel burned — Event Horizon released without movement');
		} catch (error) {
			pushLog(error instanceof Error ? error.message : 'Fuel burn unavailable');
		}
	}

	function newGame(): void {
		motionClock?.cancel();
		motionClock = null;
		specialMotion = null;
		clearEarth();
		onExit();
	}

	onDestroy(() => {
		motionClock?.cancel();
		clearEarth();
	});
</script>

{#snippet deck()}
	<CommandDeck
		{game}
		players={displayPlayers}
		{activePlayer}
		dice={game.lastMove?.dice ?? null}
		{rolling}
		{busy}
		log={dispatch}
		onRoll={roll}
		onEndTurn={finishTurn}
		onPayFuel={burnFuel}
		onNewGame={newGame}
	/>
{/snippet}

<div class="game-screen" data-layout={layout}>
	<header class="game-header">
		<div class="game-brand"><span class="brand-pip"></span> SPACE MONOPOLY <small>/ TACTICAL STAR CHART</small></div>
		<div class="header-telemetry"><span>ORBITAL RING {BOARD_SIZE}</span><strong>ROUND {String(game.round).padStart(2, '0')}</strong></div>
	</header>

	{#if layout === 'mobile'}
		<div class="mobile-deck">{@render deck()}</div>
	{/if}

	<section class="board-region" class:mobile={layout === 'mobile'} aria-label="Tactical star chart">
		<Board
			players={displayPlayers}
			activePlayerId={activePlayer.id}
			{layout}
			settled={!busy}
			{hop}
			{specialMotion}
			{earthFlyby}
			motionEffect={motionEffect}
			{effectSpace}
		>
			{#if layout !== 'mobile'}
				{@render deck()}
			{/if}
		</Board>
	</section>
</div>

<style>
	.game-screen {
		display: flex;
		flex-direction: column;
		width: 100%;
		height: 100dvh;
		min-height: 0;
		overflow: hidden;
		background:
			radial-gradient(circle at 50% 45%, rgba(75, 225, 255, 0.045), transparent 48%),
			var(--background);
	}
	.game-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex: 0 0 auto;
		min-height: 3.25rem;
		padding: 0.55rem 1rem;
		border-bottom: 1px solid var(--border-strong);
		background: rgba(6, 10, 19, 0.92);
	}
	.game-brand,
	.header-telemetry {
		font-family: var(--font-mono);
		font-size: 0.62rem;
		letter-spacing: 0.12em;
	}
	.game-brand {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		color: var(--foreground);
		font-family: var(--font-sans);
		font-weight: 700;
	}
	.game-brand small {
		color: var(--micro-foreground);
		font-family: var(--font-mono);
		font-size: 0.52rem;
		font-weight: 400;
	}
	.brand-pip {
		width: 0.5rem;
		height: 0.5rem;
		background: var(--signal-ion);
		box-shadow: 0 0 10px var(--signal-ion);
	}
	.header-telemetry {
		display: flex;
		gap: 1rem;
		color: var(--micro-foreground);
	}
	.header-telemetry strong {
		color: var(--signal-ion);
		font-weight: 400;
	}
	.board-region {
		flex: 1;
		min-height: 0;
		padding: 0.5rem;
	}
	.mobile-deck {
		flex: 0 0 auto;
		padding: 0.5rem;
	}
	.game-screen[data-layout='mobile'] {
		height: auto;
		min-height: 100dvh;
		overflow: visible;
	}
	.board-region.mobile {
		flex: 0 0 auto;
		padding: 0 0.5rem 0.75rem;
	}
	@media (max-width: 600px) {
		.game-header {
			min-height: 2.75rem;
			padding: 0.4rem 0.65rem;
		}
		.game-brand {
			font-size: 0.75rem;
		}
		.game-brand small,
		.header-telemetry span {
			display: none;
		}
		.header-telemetry {
			font-size: 0.55rem;
		}
	}
</style>
