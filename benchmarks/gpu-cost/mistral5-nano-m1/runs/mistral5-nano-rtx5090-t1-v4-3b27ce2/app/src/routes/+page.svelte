<script lang="ts">
	import { onDestroy } from "svelte";
	import Board from "$lib/components/board/Board.svelte";
	import {
		MOTION,
		planTurn,
		specialForMove,
		type MotionKind,
		type SpecialBeat,
	} from "$lib/components/board/motion";
	import SetupScreen from "$lib/components/SetupScreen.svelte";
	import {
		endTurn,
		payFuelEscape,
		rollDiceAndMove,
		rollDiceAndMoveWithDice,
	} from "$lib/engine/game";
	import type { DiceResult, GameState, PlayerCount } from "$lib/engine/types";
	import {
		gameStore,
		type E2EStage,
		queueDice,
		resetGame,
		stageGame,
		startGame,
		takeQueuedDice,
		updateGame,
	} from "$lib/stores/game.svelte";

	let busy = $state(false);
	let motionKind = $state<MotionKind>("settled");
	let visualPositions = $state<Record<string, number>>({});
	let movingPlayerId = $state<string | null>(null);
	let motionFrom = $state<number | null>(null);
	let warpFrom = $state<number | null>(null);
	let warpTo = $state<number | null>(null);
	let motionDuration = $state<number>(MOTION.hop);
	let effectKind = $state<SpecialBeat>("none");
	let effectIndex = $state<number | null>(null);
	let arrivalIndex = $state<number | null>(null);
	let trappedPlayerId = $state<string | null>(null);
	let earthPulse = $state(false);
	let diceSettling = $state(false);
	let reducedMotion = $state(false);
	let diceRoll = $state<DiceResult | null>(null);
	let presentedState = $state<GameState | null>(null);
	let currentState = $derived(gameStore.current);
	let boardState = $derived(presentedState ?? currentState);
	let motionRun = 0;
	let activeTimer: ReturnType<typeof setTimeout> | null = null;
	let activeTimerResolve: ((value: boolean) => void) | null = null;
	let earthTimer: ReturnType<typeof setTimeout> | null = null;

	function positionsFor(state: GameState): Record<string, number> {
		const positions: Record<string, number> = {};
		for (const player of state.players) positions[player.id] = player.position;
		return positions;
	}

	function requireState(): GameState {
		const state = gameStore.current;
		if (!state) throw new Error("No active mission");
		return state;
	}

	function browserSeed(): number {
		return Math.floor(Math.random() * 0x100000000) >>> 0;
	}

	function clearActiveTimer(): void {
		if (activeTimer !== null) clearTimeout(activeTimer);
		const resolve = activeTimerResolve;
		activeTimer = null;
		activeTimerResolve = null;
		resolve?.(false);
	}

	function clearTransientTimers(): void {
		if (earthTimer !== null) clearTimeout(earthTimer);
		earthTimer = null;
	}

	function clearAllTimers(): void {
		clearActiveTimer();
		clearTransientTimers();
	}

	function beginMotion(): number {
		clearAllTimers();
		motionRun += 1;
		return motionRun;
	}

	function wait(duration: number, run: number): Promise<boolean> {
		if (run !== motionRun) return Promise.resolve(false);
		if (reducedMotion || duration <= 0) return Promise.resolve(true);
		return new Promise((resolve) => {
			activeTimer = setTimeout(() => {
				activeTimer = null;
				activeTimerResolve = null;
				resolve(run === motionRun);
			}, duration);
			activeTimerResolve = resolve;
		});
	}

	function pulseEarth(run: number): void {
		if (run !== motionRun || reducedMotion) return;
		if (earthTimer !== null) clearTimeout(earthTimer);
		earthPulse = true;
		earthTimer = setTimeout(() => {
			earthTimer = null;
			if (run === motionRun) earthPulse = false;
		}, MOTION.earth);
	}

	function syncPresentation(state: GameState): void {
		presentedState = state;
		visualPositions = positionsFor(state);
		diceRoll = null;
		movingPlayerId = null;
		motionFrom = null;
		warpFrom = null;
		warpTo = null;
		motionDuration = MOTION.hop;
		effectKind = "none";
		effectIndex = null;
		arrivalIndex = null;
		earthPulse = false;
		diceSettling = false;
		motionKind = "settled";
		trappedPlayerId = null;
	}

	function finishMotion(state: GameState, run: number): void {
		if (run !== motionRun) return;
		clearTransientTimers();
		syncPresentation(state);
		busy = false;
	}

	async function choreograph(
		before: GameState,
		after: GameState,
		run: number,
		includeDice: boolean,
	): Promise<void> {
		const move = after.lastMove;
		const beforePlayer = before.players[before.currentPlayerIndex];
		if (!move || !beforePlayer || run !== motionRun) return;
		const special = specialForMove(move);
		const timing = planTurn(move.normalPath.length, special, includeDice, move.earthGranted);
		if (reducedMotion) {
			finishMotion(after, run);
			return;
		}

		if (includeDice) {
			motionKind = "dice";
			motionDuration = MOTION.dice;
			movingPlayerId = move.playerId;
			if (!(await wait(MOTION.dice, run))) return;
			diceSettling = true;
			motionKind = "settle";
			motionDuration = MOTION.hop;
		}

		if (move.normalPath.length === 0) {
			if (includeDice && !(await wait(MOTION.settle, run))) return;
			presentedState = after;
			trappedPlayerId = beforePlayer.status.kind === "black-hole" ? beforePlayer.id : null;
			finishMotion(after, run);
			return;
		}

		movingPlayerId = move.playerId;
		motionFrom = beforePlayer.position;
		motionKind = includeDice ? "settle" : "flight";
		motionDuration = MOTION.hop;
		let previous = beforePlayer.position;
		for (let index = 0; index < move.normalPath.length; index += 1) {
			const next = move.normalPath[index];
			if (next === undefined || run !== motionRun) return;
			const from = previous;
			previous = next;
			motionFrom = from;
			visualPositions = { ...visualPositions, [move.playerId]: next };
			const isFirstHop = index === 0;
			const isFinalHop = index === move.normalPath.length - 1;
			motionKind = isFirstHop && includeDice ? "settle" : "flight";
			motionDuration = MOTION.hop;
			if (next === 0 && move.earthGranted) pulseEarth(run);
			if (
				isFinalHop &&
				move.warp &&
				move.warpPath.includes(0) &&
				!move.normalPath.includes(0)
			) {
				pulseEarth(run);
			}

			if (isFinalHop && move.warp) {
				effectKind = "warp";
				effectIndex = move.landingIndex;
				warpFrom = move.warp.from;
				warpTo = move.warp.to;
				motionKind = "warp";
				motionDuration = MOTION.warp;
				if (!(await wait(MOTION.warp - MOTION.arrival, run))) return;
				arrivalIndex = move.finalPosition;
				if (!(await wait(MOTION.arrival, run))) return;
				finishMotion(after, run);
				return;
			}
			if (isFinalHop && move.captured) {
				effectKind = "capture";
				effectIndex = move.landingIndex;
				trappedPlayerId = move.playerId;
				motionKind = "capture";
				motionDuration = MOTION.capture;
				if (!(await wait(MOTION.capture - MOTION.arrival, run))) return;
				arrivalIndex = move.finalPosition;
				if (!(await wait(MOTION.arrival, run))) return;
				finishMotion(after, run);
				return;
			}
			if (!(await wait(MOTION.hop, run))) return;
		}

		arrivalIndex = move.finalPosition;
		motionKind = "arrival";
		motionDuration = MOTION.arrival;
		if (!(await wait(Math.max(0, timing.end - timing.arrivalStart), run))) return;
		finishMotion(after, run);
	}

	function stageAndSync(input: E2EStage): void {
		cancelMotion();
		stageGame(input);
		const state = gameStore.current;
		if (state) {
			busy = false;
			syncPresentation(state);
		}
	}

	function handleLaunch(count: PlayerCount): void {
		cancelMotion();
		startGame(count, browserSeed());
		const state = gameStore.current;
		if (state) {
			busy = false;
			syncPresentation(state);
		}
	}

	function handleRoll(): void {
		if (busy) return;
		const before = requireState();
		const forced = takeQueuedDice();
		let after: GameState;
		try {
			after = forced ? rollDiceAndMoveWithDice(before, forced) : rollDiceAndMove(before);
		} catch {
			return;
		}
		busy = true;
		earthPulse = false;
		diceSettling = false;
		effectKind = "none";
		effectIndex = null;
		arrivalIndex = null;
		trappedPlayerId = null;
		const run = beginMotion();
		presentedState = before;
		visualPositions = positionsFor(before);
		movingPlayerId = null;
		motionFrom = null;
		warpFrom = null;
		warpTo = null;
		diceRoll = after.lastRoll;
		motionKind = "dice";
		motionDuration = MOTION.dice;
		updateGame(after);
		void choreograph(before, after, run, true);
	}

	function handleEndTurn(): void {
		if (busy) return;
		const state = endTurn(requireState());
		updateGame(state);
		syncPresentation(state);
	}

	function handleEscape(): void {
		if (busy) return;
		const before = requireState();
		let after: GameState;
		try {
			after = payFuelEscape(before);
		} catch {
			return;
		}
		updateGame(after);
		if (after.lastMove?.escape !== "paid") {
			syncPresentation(after);
			return;
		}
		busy = true;
		earthPulse = false;
		diceSettling = false;
		effectKind = "none";
		effectIndex = null;
		arrivalIndex = null;
		const run = beginMotion();
		presentedState = before;
		visualPositions = positionsFor(before);
		movingPlayerId = null;
		motionFrom = null;
		warpFrom = null;
		warpTo = null;
		diceRoll = before.lastRoll;
		motionKind = "flight";
		motionDuration = MOTION.hop;
		void choreograph(before, after, run, false);
	}

	function cancelMotion(): void {
		motionRun += 1;
		clearAllTimers();
		busy = false;
		movingPlayerId = null;
		motionFrom = null;
		warpFrom = null;
		warpTo = null;
		earthPulse = false;
		diceSettling = false;
		effectKind = "none";
		effectIndex = null;
		arrivalIndex = null;
		trappedPlayerId = null;
		motionKind = "settled";
	}

	function handleNewGame(): void {
		cancelMotion();
		resetGame();
		presentedState = null;
		visualPositions = {};
		diceRoll = null;
	}

	$effect(() => {
		const media = window.matchMedia("(prefers-reduced-motion: reduce)");
		const updatePreference = () => {
			reducedMotion = media.matches;
			if (reducedMotion && busy && gameStore.current) {
				cancelMotion();
				syncPresentation(gameStore.current);
			}
		};
		updatePreference();
		media.addEventListener("change", updatePreference);
		return () => media.removeEventListener("change", updatePreference);
	});

	$effect(() => {
		if (new URLSearchParams(window.location.search).get("e2e") !== "1") return;
		window.__spaceMonopolyE2E = { stage: stageAndSync, queueDice };
		return () => {
			delete window.__spaceMonopolyE2E;
		};
	});

	onDestroy(cancelMotion);
</script>

{#if gameStore.screen === "setup"}
	<SetupScreen onLaunch={handleLaunch} />
{:else if boardState}
	<Board
		gameState={boardState}
		{diceRoll}
		{visualPositions}
		{movingPlayerId}
		{motionFrom}
		{warpFrom}
		{warpTo}
		{motionDuration}
		{effectKind}
		{effectIndex}
		{arrivalIndex}
		{trappedPlayerId}
		{motionKind}
		{earthPulse}
		{diceSettling}
		{busy}
		onRoll={handleRoll}
		onEndTurn={handleEndTurn}
		onEscape={handleEscape}
		onNewGame={handleNewGame}
	/>
{/if}
