<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import Board from '$lib/components/board/Board.svelte';
	import CommandDeck from '$lib/components/hud/CommandDeck.svelte';
	import SetupScreen from '$lib/components/SetupScreen.svelte';
	import {
		ChoreographyRunner,
		getFlybyDelay,
		getMotionPlan,
		MOTION,
		randomDice,
		type FlightEffect,
		type FlightMode,
	} from '$lib/choreography';
	import { isBoardIndex } from '$lib/engine/board';
	import {
		createGame,
		endTurn,
		getActivePlayer,
		payBlackHoleEscape,
		rollDiceAndMove,
		totalDice,
	} from '$lib/engine/game';
	import {
		EARTH_GRANT,
		type BlackHoleState,
		type DicePair,
		type GameState,
		type PlayerCount,
	} from '$lib/engine/types';
	import { formatIndex } from '$lib/format';
	import type { SpaceMonopolyTestApi, TestScenario } from '$lib/test-api';

	const reducedMotion = new MediaQuery('(prefers-reduced-motion: reduce)');
	const runner = new ChoreographyRunner();
	let game = $state<GameState | null>(null);
	let visualPositions = $state<number[]>([]);
	let animating = $state(false);
	let diceTumbling = $state(false);
	let flightPlayerId = $state<number | null>(null);
	let flightMode = $state<FlightMode>(null);
	let flightDuration = $state<number>(MOTION.hop);
	let effect = $state<FlightEffect | null>(null);
	let flyby = $state(false);
	let flybyDuration = $state<number>(MOTION.flyby);
	let flybyGeneration = 0;
	let dispatch = $state<string[]>([]);
	let queuedDice: DicePair | null = null;
	let hopStep = 0;

	function clearFlight(clearFlyby = true): void {
		animating = false;
		diceTumbling = false;
		flightPlayerId = null;
		flightMode = null;
		effect = null;
		if (clearFlyby) {
			flybyGeneration += 1;
			flyby = false;
		}
	}

	function collapseMotion(): void {
		runner.cancel();
		if (game) visualPositions = game.players.map((player) => player.position);
		clearFlight();
	}

	function triggerFlyby(duration: number): void {
		const generation = ++flybyGeneration;
		flybyDuration = duration;
		flyby = true;
		void runner.wait(duration).then((active) => {
			if (active && generation === flybyGeneration) flyby = false;
		});
	}

	function launch(count: PlayerCount): void {
		runner.cancel();
		game = createGame(count);
		visualPositions = game.players.map((player) => player.position);
		dispatch = [`Mission initialized · ${count} commanders cleared for launch`];
		queuedDice = null;
		hopStep = 0;
		clearFlight();
	}

	function reset(): void {
		runner.cancel();
		game = null;
		visualPositions = [];
		dispatch = [];
		queuedDice = null;
		hopStep = 0;
		clearFlight();
	}

	function movementMessage(next: GameState): string {
		const player = getActivePlayer(next);
		const move = next.lastMove;
		const roll = next.lastRoll;
		if (!move || !roll) return `${player.name} · flight vector locked`;
		const total = totalDice(roll);
		if (move.blocked) {
			return `${player.name} held in Event Horizon · roll doubles or burn fuel`;
		}
		if (move.escaped) {
			return `${player.name} escaped Event Horizon · Sector ${formatIndex(move.destination)}`;
		}
		if (move.warp) {
			const portal = move.warp === 'alpha' ? 'Wormhole Alpha' : 'Wormhole Beta';
			return `${player.name} rolled ${total} · ${portal} warp → Sector ${formatIndex(move.destination)}`;
		}
		let message = `${player.name} rolled ${total} · Sector ${formatIndex(move.from)} → ${formatIndex(move.destination)}`;
		if (move.earthGrants > 0) {
			message += ` · Earth Flyby +${move.earthGrants * EARTH_GRANT} CR`;
		}
		if (move.captured) message += ' · Event Horizon lock';
		return message;
	}

	function showEffect(next: GameState, phase: 'pre' | 'post'): void {
		const move = next.lastMove;
		if (!move || (!move.warp && !move.captured)) return;
		const entry = move.path[move.path.length - 1] ?? move.from;
		effect = {
			type: move.warp ? 'warp' : 'capture',
			entry,
			exit: move.destination,
			phase,
		};
	}

	function finish(next: GameState): void {
		visualPositions = next.players.map((player) => player.position);
		// The non-blocking grant badge finishes its own fade after arrival.
		clearFlight(false);
	}

	async function performRoll(paid: boolean): Promise<void> {
		if (!game || animating) return;
		const source = queuedDice ?? randomDice();
		queuedDice = null;
		let next: GameState;
		try {
			next = paid ? payBlackHoleEscape(game, source) : rollDiceAndMove(game, source);
		} catch (error) {
			dispatch = [error instanceof Error ? error.message : 'Flight action rejected', ...dispatch];
			return;
		}

		game = next;
		dispatch = [movementMessage(next), ...dispatch].slice(0, 8);
		if (reducedMotion.current) {
			visualPositions = next.players.map((player) => player.position);
			clearFlight();
			return;
		}

		const move = next.lastMove;
		const plan = getMotionPlan(move, false);
		const playerId = getActivePlayer(next).id;
		runner.begin();
		animating = true;
		diceTumbling = true;
		flightPlayerId = move?.blocked ? null : playerId;
		flightMode = null;
		flightDuration = plan.hop;
		flybyGeneration += 1;
		flyby = false;

		if (!(await runner.wait(plan.diceTumble))) return;
		diceTumbling = false;
		if (!(await runner.wait(plan.diceSettle))) return;

		if (!move || move.blocked) {
			if (!(await runner.wait(plan.arrival))) return;
			finish(next);
			return;
		}

		const flybyDelay = getFlybyDelay(move, plan);
		if (flybyDelay !== null) {
			void runner.wait(flybyDelay).then((active) => {
				if (active) triggerFlyby(MOTION.flyby);
			});
		}

		const special = move.warp ? 'warp' : move.captured ? 'capture' : null;
		const ordinaryDuration = move.path.length * plan.hop;
		const specialStart = ordinaryDuration - plan.specialPre;
		if (special) {
			if (specialStart <= 0) {
				showEffect(next, 'pre');
			} else {
				void runner.wait(specialStart).then((active) => {
					if (active) showEffect(next, 'pre');
				});
			}
		}

		for (let index = 0; index < move.path.length; index += 1) {
			const position = move.path[index];
			if (position === undefined) continue;
			visualPositions = visualPositions.map((current, playerIndex) =>
				playerIndex === playerId ? position : current,
			);
			hopStep += 1;
			flightMode = hopStep % 2 === 0 ? 'hop-b' : 'hop-a';
			flightDuration = plan.hop;
			if (!(await runner.wait(plan.hop))) return;
		}

		if (special) {
			showEffect(next, 'post');
			flightMode = special === 'warp' ? 'warp' : 'capture';
			flightDuration = plan.specialPost;
			visualPositions = visualPositions.map((current, playerIndex) =>
				playerIndex === playerId ? move.destination : current,
			);
			if (!(await runner.wait(plan.specialPost))) return;
			effect = null;
		}

		flightMode = null;
		if (!(await runner.wait(plan.arrival))) return;
		finish(next);
	}

	function handleRoll(paid = false): void {
		if (!game || animating) return;
		void performRoll(paid);
	}

	function handleEndTurn(): void {
		if (!game || animating) return;
		try {
			const next = endTurn(game);
			game = next;
			visualPositions = next.players.map((player) => player.position);
			dispatch = [`Handoff · ${getActivePlayer(next).name} has command`, ...dispatch].slice(0, 8);
		} catch (error) {
			dispatch = [error instanceof Error ? error.message : 'Turn transition rejected', ...dispatch];
		}
	}

	function setScenario(scenario: TestScenario): void {
		if (!game) throw new Error('Launch a mission before configuring a scenario.');
		runner.cancel();
		const playerId = scenario.playerId ?? game.currentPlayerIndex;
		const playerIndex = game.players.findIndex((player) => player.id === playerId);
		const current = game.players[playerIndex];
		if (!current) throw new Error('Unknown fleet seat.');
		const position = scenario.position ?? current.position;
		const credits = scenario.credits ?? current.credits;
		const blackHole: BlackHoleState = scenario.blackHole ?? current.blackHole;
		if (!isBoardIndex(position)) throw new Error('Scenario sector is outside the board.');
		if (!Number.isFinite(credits) || credits < 0) throw new Error('Scenario credits are invalid.');
		if (
			blackHole.status === 'trapped' &&
			(!Number.isInteger(blackHole.turns) || blackHole.turns < 0)
		) {
			throw new Error('Scenario trap counter is invalid.');
		}
		const players = game.players.map((player, index) =>
			index === playerIndex ? { ...player, position, credits, blackHole } : player,
		);
		game = {
			...game,
			players,
			currentPlayerIndex: playerIndex,
			lastRoll: null,
			lastMove: null,
			phase: 'awaiting-roll',
		};
		visualPositions = players.map((player) => player.position);
		queuedDice = null;
		hopStep = 0;
		clearFlight();
		dispatch = [`Scenario uplink · ${current.name} at Sector ${formatIndex(position)}`];
	}

	onMount(() => {
		const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
		const handleMotionChange = (event: MediaQueryListEvent): void => {
			if (event.matches) collapseMotion();
		};
		motionQuery.addEventListener('change', handleMotionChange);
		const api: SpaceMonopolyTestApi = {
			queueDice: (dice) => {
				queuedDice = dice;
			},
			setScenario,
			getState: () => game,
			isAnimating: () => animating,
		};
		if (new URLSearchParams(window.location.search).get('e2e') === '1') {
			window.__spaceMonopolyTest = api;
		}
		return () => {
			motionQuery.removeEventListener('change', handleMotionChange);
			runner.cancel();
			if (window.__spaceMonopolyTest === api) delete window.__spaceMonopolyTest;
		};
	});

	onDestroy(() => runner.cancel());
</script>

<svelte:head>
	<title>Space Monopoly // Orbital Flight Deck</title>
	<meta name="theme-color" content="#060a13" />
</svelte:head>

{#if game}
	<main class="game-screen">
		<header class="game-header">
			<div class="game-brand">
				<span class="brand-reticle" aria-hidden="true"></span>
				<div><strong>SPACE MONOPOLY</strong><small>ORBITAL FLIGHT DECK // CASSINI</small></div>
			</div>
			<div class="header-status"><span class="status-dot"></span> LOCAL MISSION · {game.players.length} FLEETS</div>
		</header>
		<div class="board-container">
			<Board
				players={game.players}
				positions={visualPositions}
				activePlayerId={getActivePlayer(game).id}
				{animating}
				reducedMotion={reducedMotion.current}
				{flightPlayerId}
				{flightMode}
				{flightDuration}
				{effect}
				{flyby}
				flybyDuration={flybyDuration}
			>
				<CommandDeck
					{game}
					{animating}
					{diceTumbling}
					reducedMotion={reducedMotion.current}
					log={dispatch}
					onRoll={handleRoll}
					onEndTurn={handleEndTurn}
					onNewGame={reset}
				/>
			</Board>
		</div>
	</main>
{:else}
	<SetupScreen onLaunch={launch} />
{/if}

<style>
	.game-screen {
		display: flex;
		flex-direction: column;
		height: 100dvh;
		min-height: 100dvh;
		overflow: hidden;
		background:
			radial-gradient(circle at 50% 45%, rgba(75, 225, 255, 0.045), transparent 45%),
			var(--background);
	}
	.game-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		min-height: 58px;
		padding: 8px 18px;
		border-bottom: 1px solid var(--border-strong);
		background: rgba(6, 10, 19, 0.94);
	}
	.game-brand { display: flex; align-items: center; gap: 10px; }
	.brand-reticle {
		width: 25px;
		height: 25px;
		border: 1px solid var(--signal-ion);
		transform: rotate(45deg);
		box-shadow: inset 0 0 0 5px var(--background), inset 0 0 0 6px var(--signal-ion);
	}
	.game-brand strong { display: block; font-size: 15px; letter-spacing: 0.08em; }
	.game-brand small,
	.header-status {
		display: block;
		color: var(--micro-foreground);
		font-family: var(--font-mono);
		font-size: 8px;
		letter-spacing: 0.12em;
	}
	.header-status { color: var(--signal-mint); }
	.status-dot {
		display: inline-block;
		width: 6px;
		height: 6px;
		margin-right: 6px;
		border-radius: 50%;
		background: var(--signal-mint);
		box-shadow: 0 0 7px var(--signal-mint);
	}
	.board-container {
		display: flex;
		flex: 1;
		min-height: 0;
		overflow: hidden;
		padding: 12px;
	}
	@media (max-width: 700px) {
		.game-header { min-height: 52px; padding: 7px 10px; }
		.game-brand strong { font-size: 13px; }
		.game-brand small { font-size: 7px; }
		.header-status { max-width: 130px; text-align: right; line-height: 1.4; }
		.board-container { padding: 8px; }
	}
</style>
