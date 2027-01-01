<script lang="ts">
	import Board from '$lib/components/board/Board.svelte';
	import CommandDeck from '$lib/components/hud/CommandDeck.svelte';
	import SetupScreen from '$lib/components/setup/SetupScreen.svelte';
	import { CHOREO, prefersReducedMotion, runSteps } from '$lib/choreography';
	import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from '$lib/engine/game';
	import type { GameState, MoveRecord } from '$lib/engine/types';

	type Screen = 'setup' | 'game';

	let screen = $state<Screen>('setup');
	let game = $state<GameState | null>(null);
	let displayPositions = $state<number[]>([]);
	let settled = $state(true);
	let busy = $state(false);
	let rolling = $state(false);
	let diceDisplay = $state<readonly [number, number] | null>(null);
	let log = $state<string[]>([]);
	let fx = $state<{ space: number; kind: 'warp' | 'capture' } | null>(null);
	let diceQueue = $state<readonly (readonly [number, number])[]>([]);
	let generation = 0;

	$effect(() => {
		if (new URLSearchParams(window.location.search).get('test') !== '1') return;
		window.__XSPACE_TEST__ = {
			setDiceQueue: (dice) => {
				diceQueue = dice;
			},
		};
		return () => {
			delete window.__XSPACE_TEST__;
		};
	});

	function pushLog(entry: string): void {
		log = [...log.slice(-11), entry];
	}

	function describeMove(move: MoveRecord, playerName: string): string {
		if (move.warpedFrom !== null) {
			return `${playerName} warped via Wormhole ${move.warpedFrom === 7 ? 'Alpha' : 'Beta'} → Sector ${move.warpedFrom === 7 ? 21 : 7}`;
		}
		if (move.trapped) return `${playerName}: Event Horizon lock — roll doubles or burn 50 CR`;
		if (move.autoPaid) return `${playerName} auto-paid 50 CR thruster fuel — freed from Black Hole`;
		if (move.escaped && move.path.length === 0) {
			return `${playerName} paid 50 CR thruster fuel — freed from Black Hole`;
		}
		if (move.escaped) return `${playerName} escaped with doubles and flew ${move.path.length} sectors`;
		if (move.path.length === 0) return `${playerName} rolled ${move.dice.join(' + ')} — trapped, no movement`;
		return `${playerName} flew ${move.path.length} sectors to ${String(move.path.at(-1)).padStart(2, '0')}`;
	}

	function launch(count: 2 | 3 | 4): void {
		generation++;
		const next = createGame(count);
		game = next;
		displayPositions = next.players.map(() => 0);
		diceDisplay = null;
		fx = null;
		busy = false;
		settled = true;
		log = [`Mission launched — ${count} commanders. ${next.players[0]?.name} to roll.`];
		screen = 'game';
	}

	function nextDice(): readonly [number, number] {
		const queued = diceQueue[0];
		if (queued) {
			diceQueue = diceQueue.slice(1);
			return queued;
		}
		return [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)] as const;
	}

	async function handleRoll(): Promise<void> {
		if (!game || busy || game.turnPhase !== 'awaitingRoll') return;
		const gen = ++generation;
		const dice = nextDice();
		const player = game.players[game.currentPlayerIndex];
		if (!player) return;
		const settledState = rollDiceAndMove(game, dice);
		game = settledState;
		const move = settledState.lastMove;
		if (!move) return;
		pushLog(describeMove(move, player.name));
		if (move.earthGrant > 0 && !move.warpedFrom) {
			pushLog('Earth Flyby: +200 CR Mission Grant credited');
		}

		if (prefersReducedMotion()) {
			displayPositions = settledState.players.map((p) => p.position);
			diceDisplay = dice;
			rolling = false;
			settled = true;
			busy = false;
			return;
		}

		busy = true;
		settled = false;
		diceDisplay = dice;
		rolling = true;
		const cancelled = () => gen !== generation;
		await new Promise((r) => setTimeout(r, CHOREO.diceTumbleMs));
		if (cancelled()) return;
		rolling = false;
		await new Promise((r) => setTimeout(r, CHOREO.diceSettleMs));
		if (cancelled()) return;

		const steps = move.path.map((space) => () => {
			displayPositions = displayPositions.map((pos, i) => (i === player.id ? space : pos));
		});
		const ok = await runSteps(steps, CHOREO.stepMs, cancelled);
		if (!ok) return;
		await new Promise((r) => setTimeout(r, CHOREO.arrivalMs));
		if (cancelled()) return;

		displayPositions = settledState.players.map((p) => p.position);
		if (move.warpedFrom !== null) {
			fx = { space: player.position, kind: 'warp' };
		} else if (move.trapped) {
			fx = { space: 14, kind: 'capture' };
		}
		settled = true;
		busy = false;
	}

	function handleEndTurn(): void {
		if (!game || busy) return;
		game = endTurn(game);
		const next = game.players[game.currentPlayerIndex];
		if (next) pushLog(`${next.name} assumes command.`);
	}

	function handlePayEscape(): void {
		if (!game || busy) return;
		game = payBlackHoleEscape(game);
		pushLog(`${game.players[game.currentPlayerIndex]?.name ?? 'Commander'} paid 50 CR thruster fuel — freed.`);
	}

	function handleNewGame(): void {
		generation++;
		busy = false;
		rolling = false;
		fx = null;
		game = null;
		screen = 'setup';
	}
</script>

{#if screen === 'setup' || !game}
	<SetupScreen onLaunch={launch} />
{:else}
	<Board {game} {displayPositions} {settled} {fx}>
		<CommandDeck
			{game}
			{diceDisplay}
			{rolling}
			{busy}
			{log}
			onRoll={handleRoll}
			onEndTurn={handleEndTurn}
			onPayEscape={handlePayEscape}
			onNewGame={handleNewGame}
		/>
	</Board>
{/if}
