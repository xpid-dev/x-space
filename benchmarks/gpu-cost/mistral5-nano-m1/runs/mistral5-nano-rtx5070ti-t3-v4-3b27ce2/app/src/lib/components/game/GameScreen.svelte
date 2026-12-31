<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import CommandDeck from '$lib/components/hud/CommandDeck.svelte';
	import SpaceBoard from '$lib/components/board/SpaceBoard.svelte';
	import { BLACK_HOLE_INDEX, EARTH_INDEX } from '$lib/engine/board';
	import {
		CAPTURE_MS,
		EARTH_MS,
		TURN_INPUT_LOCK_MS,
		ChoreographyQueue,
		planChoreography,
		type ChoreographyEffect,
		type ChoreographyEvent,
	} from './choreography';
	import { takeQueuedDice } from '$lib/test-hooks';
	import { endTurn, payBlackHoleEscape, rollDiceAndMove } from '$lib/engine/game';
	import type { GameState, MovementReceipt } from '$lib/engine/types';

	interface Props {
		game: GameState;
		onGameChange: (state: GameState) => void;
		onNewGame: () => void;
	}

	let { game, onGameChange, onNewGame }: Props = $props();
	let visualPositions = $state<number[]>(Array.from({ length: 4 }, () => 0));
	let busy = $state(false);
	let settled = $state(false);
	let tumbling = $state(false);
	let diceRevealed = $state(true);
	let reducedMotion = $state(false);
	let hoppingPlayerId = $state<number | null>(null);
	let hopSerial = $state(0);
	let rollSerial = $state(0);
	let effect = $state<ChoreographyEffect | null>(null);
	let earthEffect = $state<ChoreographyEffect | null>(null);
	let effectSerial = 0;
	let earthSerial = 0;
	let pendingTurn: GameState | null = null;
	const queue = new ChoreographyQueue();
	let activePlayerId = $derived(game.players[game.currentPlayerIndex]?.id ?? 0);

	function stalePendingTurn(): boolean {
		if (pendingTurn === null) return false;
		return (
			game.currentPlayerIndex !== pendingTurn.currentPlayerIndex ||
			game.phase !== pendingTurn.phase ||
			game.round !== pendingTurn.round
		);
	}

	function clearTransient(): void {
		effectSerial += 1;
		earthSerial += 1;
		effect = null;
		earthEffect = null;
	}

	function interrupt(): void {
		queue.cancel();
		clearTransient();
	}

	function syncVisualState(): void {
		interrupt();
		visualPositions = game.players.map((player) => player.position);
		busy = false;
		settled = true;
		tumbling = false;
		diceRevealed = true;
		hoppingPlayerId = null;
		pendingTurn = null;
	}

	function startEarth(): Promise<boolean> {
		const serial = ++earthSerial;
		earthEffect = { kind: 'earth', from: EARTH_INDEX, to: EARTH_INDEX };
		return queue.wait(EARTH_MS).then((completed) => {
			if (completed && earthSerial === serial) earthEffect = null;
			return completed;
		});
	}

	function startCapture(): Promise<boolean> {
		const serial = ++effectSerial;
		effect = { kind: 'capture', from: BLACK_HOLE_INDEX, to: BLACK_HOLE_INDEX };
		return queue.wait(CAPTURE_MS).then((completed) => {
			if (completed && effectSerial === serial) effect = null;
			return completed;
		});
	}

	async function play(receipt: MovementReceipt, withDice: boolean): Promise<void> {
		const plan = planChoreography(receipt, withDice);
		const events = [...plan.events].sort((a, b) => a.at - b.at);
		const pending: Promise<boolean>[] = [];
		let cursor = 0;

		const runEvent = (event: ChoreographyEvent): void => {
			switch (event.kind) {
				case 'dice':
				case 'arrival':
					return;
				case 'dice-reveal':
					diceRevealed = true;
					tumbling = false;
					return;
				case 'step':
					if (event.position !== undefined) {
						visualPositions[receipt.playerId] = event.position;
						hoppingPlayerId = receipt.playerId;
						hopSerial += 1;
					}
					return;
				case 'warp-step':
					if (event.position !== undefined) {
						visualPositions[receipt.playerId] = event.position;
						hoppingPlayerId = receipt.playerId;
					}
					return;
				case 'warp':
					if (receipt.warp) {
						effect = {
							kind: 'warp',
							from: receipt.warp.from,
							to: receipt.warp.to,
							phase: 'traverse',
						};
					}
					return;
				case 'warp-exit':
					if (receipt.warp) {
						effect = {
							kind: 'warp',
							from: receipt.warp.from,
							to: receipt.warp.to,
							phase: 'exit',
						};
					}
					return;
				case 'capture':
					pending.push(startCapture());
					return;
				case 'earth':
					pending.push(startEarth());
					return;
			}
		};

		for (const event of events) {
			const delay = Math.max(0, event.at - cursor);
			if (delay > 0 && !await queue.wait(delay)) return;
			cursor = Math.max(cursor, event.at);
			runEvent(event);
		}
		const remaining = Math.max(0, plan.settledAt - cursor);
		if (remaining > 0 && !await queue.wait(remaining)) return;
		const results = await Promise.all(pending);
		if (results.some((completed) => !completed)) return;
		clearTransient();
		hoppingPlayerId = null;
		diceRevealed = true;
		settled = true;
		busy = false;
		tumbling = false;
	}

	function beginChoreography(next: GameState, withDice: boolean): void {
		const receipt = next.lastMovement;
		if (!receipt) return;
		busy = true;
		settled = false;
		clearTransient();
		if (withDice) {
			rollSerial += 1;
			tumbling = true;
			diceRevealed = false;
		} else {
			tumbling = false;
			diceRevealed = true;
		}
		if (reducedMotion) {
			visualPositions = next.players.map((player) => player.position);
			busy = false;
			settled = true;
			tumbling = false;
			diceRevealed = true;
			hoppingPlayerId = null;
			clearTransient();
			return;
		}
		void play(receipt, withDice);
	}

	function handleRoll(): void {
		if (busy || stalePendingTurn() || game.phase !== 'awaiting-roll') {
			return;
		}
		interrupt();
		const queuedDice = takeQueuedDice();
		const next = rollDiceAndMove(game, queuedDice ?? undefined);
		pendingTurn = null;
		busy = true;
		onGameChange(next);
		beginChoreography(next, true);
	}

	function handleEndTurn(): void {
		if (busy || stalePendingTurn()) return;
		if (game.phase !== 'awaiting-end-turn' && game.phase !== 'black-hole-choice') return;
		interrupt();
		busy = true;
		const next = endTurn(game);
		pendingTurn = next;
		onGameChange(next);
		visualPositions = next.players.map((player) => player.position);
		settled = true;
		tumbling = false;
		diceRevealed = true;
		hoppingPlayerId = null;
		clearTransient();
		void queue.wait(TURN_INPUT_LOCK_MS).then((completed) => {
			if (completed) busy = false;
		});
	}

	function handlePayEscape(): void {
		if (busy || stalePendingTurn() || game.phase !== 'black-hole-choice') {
			return;
		}
		interrupt();
		const next = payBlackHoleEscape(game);
		busy = true;
		onGameChange(next);
		beginChoreography(next, false);
	}

	function handleNewGame(): void {
		pendingTurn = null;
		interrupt();
		onNewGame();
	}

	onMount(() => {
		syncVisualState();
		const media = window.matchMedia('(prefers-reduced-motion: reduce)');
		const updateMotionPreference = () => {
			reducedMotion = media.matches;
			if (media.matches) syncVisualState();
		};
		updateMotionPreference();
		media.addEventListener('change', updateMotionPreference);
		return () => media.removeEventListener('change', updateMotionPreference);
	});

	onDestroy(() => {
		pendingTurn = null;
		queue.cancel();
	});
</script>

<main class="game-screen" data-game-screen>
	<header class="game-bar">
		<span class="game-brand">SPACE <b>MONOPOLY</b></span>
		<span class="game-telemetry">ORBITAL FLIGHT DECK // 28-SECTOR RING</span>
		<span class="game-status"><i></i> LIVE TACTICAL TABLE</span>
	</header>
	<div class="board-viewport">
		<SpaceBoard
			players={game.players}
			{visualPositions}
			{activePlayerId}
			phase={game.phase}
			{settled}
			{hoppingPlayerId}
			{hopSerial}
			{effect}
			{earthEffect}
		>
			<CommandDeck
				{game}
				{busy}
				{settled}
				{tumbling}
				{diceRevealed}
				{rollSerial}
				onRoll={handleRoll}
				onEndTurn={handleEndTurn}
				onPayEscape={handlePayEscape}
				onNewGame={handleNewGame}
			/>
		</SpaceBoard>
	</div>
</main>

<style>
	.game-screen {
		display: flex;
		height: 100dvh;
		min-height: 620px;
		flex-direction: column;
		overflow-x: hidden;
		background:
			radial-gradient(ellipse at 50% 40%, rgb(27 37 55 / 45%), transparent 65%),
			var(--background);
	}
	.game-bar {
		display: flex;
		flex: 0 0 48px;
		align-items: center;
		gap: 18px;
		padding: 0 16px;
		border-bottom: 1px solid var(--border-strong);
		background: #070d18;
	}
	.game-brand { color: var(--foreground); font-size: 15px; letter-spacing: 0.08em; }
	.game-brand b { color: var(--signal-ion); }
	.game-telemetry, .game-status { color: var(--micro-foreground); font-family: var(--font-mono); font-size: 10px; letter-spacing: 0.1em; }
	.game-status { display: flex; align-items: center; gap: 6px; margin-left: auto; color: var(--signal-mint); }
	.game-status i { width: 5px; height: 5px; border-radius: 50%; background: var(--signal-mint); }
	.board-viewport { flex: 1; min-height: 0; padding: 6px; }
	@media (max-width: 600px) {
		.game-screen { height: 100dvh; min-height: 0; overflow: hidden; }
		.game-bar { flex-basis: 40px; gap: 8px; padding: 0 10px; }
		.game-brand { font-size: 12px; }
		.game-telemetry { display: none; }
		.game-status { font-size: 9px; }
		.board-viewport { flex: 1; min-height: 0; padding: 4px; }
	}
	@media (prefers-reduced-motion: reduce) {
		.game-status i { box-shadow: none; }
	}
</style>
