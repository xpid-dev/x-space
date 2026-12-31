<script lang="ts">
	import { onMount, tick } from "svelte";
	import Board from "$lib/components/board/Board.svelte";
	import {
		ChoreographyQueue,
		createIdleFrame,
		type ChoreographyFrame,
	} from "$lib/components/board/choreography";
	import SetupScreen from "$lib/components/setup/SetupScreen.svelte";
	import {
		createGame,
		endTurn as endTurnEngine,
		payBlackHoleEscape as payEscapeEngine,
		rollDiceAndMove,
	} from "$lib/engine/game";
	import type { DiceInput, DiceRoll, GameState } from "$lib/engine/types";
	import type { SpaceMonopolyE2EApi } from "$lib/stores/e2e";

	type PlayerCount = 2 | 3 | 4;

	function idleFrame(state: GameState, dice: DiceRoll | null = null): ChoreographyFrame {
		return createIdleFrame(state.players, state.receipt, dice);
	}

	const initialGame = createGame(2);
	let screen = $state<"setup" | "board">("setup");
	let game = $state<GameState>(initialGame);
	let frame = $state<ChoreographyFrame>(idleFrame(initialGame));
	let choreographing = $state(false);
	let reducedMotion = $state(false);
	let actionError = $state<string | null>(null);
	let diceQueue = $state<DiceInput[]>([]);
	let queue = $state.raw<ChoreographyQueue | null>(null);
	let choreographyGeneration = 0;

	function messageFor(error: unknown): string {
		return error instanceof Error ? error.message : "Flight action unavailable";
	}

	function cancelChoreography(): void {
		choreographyGeneration += 1;
		queue?.cancel();
		queue = null;
		choreographing = false;
		frame = idleFrame(game, game.lastRoll);
	}

	function settleActive(): void {
		const active = queue;
		if (!active) {
			frame = idleFrame(game, game.lastRoll);
			return;
		}
		active.fastForward();
		if (queue === active) {
			choreographyGeneration += 1;
			active.cancel();
			queue = null;
			choreographing = false;
			frame = idleFrame(game, game.lastRoll);
		}
	}

	function commit(next: GameState): void {
		if (!next.receipt) {
			actionError = "Movement receipt missing";
			return;
		}
		if (queue) cancelChoreography();
		game = next;
		actionError = null;
		choreographing = true;
		const generation = ++choreographyGeneration;
		const nextQueue = new ChoreographyQueue(
			next.players,
			next.receipt,
			reducedMotion,
			(nextFrame) => {
				if (generation === choreographyGeneration) frame = nextFrame;
			},
			() => {
				if (generation !== choreographyGeneration) return;
				queue = null;
				choreographing = false;
				frame = idleFrame(game, game.lastRoll);
			},
		);
		queue = nextQueue;
		nextQueue.start();
	}

	function startRoll(): void {
		if (screen !== "board" || choreographing || game.phase !== "ready") return;
		try {
			const dice = diceQueue.shift();
			commit(rollDiceAndMove(game, dice));
		} catch (error) {
			actionError = messageFor(error);
		}
	}

	function payEscape(): void {
		if (choreographing) return;
		try {
			commit(payEscapeEngine(game));
		} catch (error) {
			actionError = messageFor(error);
		}
	}

	function endTurn(): void {
		if (choreographing) return;
		try {
			game = endTurnEngine(game);
			frame = idleFrame(game, game.lastRoll);
			actionError = null;
		} catch (error) {
			actionError = messageFor(error);
		}
	}

	function startGame(count: PlayerCount): void {
		cancelChoreography();
		game = createGame(count);
		frame = idleFrame(game);
		diceQueue = [];
		actionError = null;
		screen = "board";
		void tick().then(() => window.scrollTo(0, 0));
	}

	function newGame(): void {
		cancelChoreography();
		diceQueue = [];
		actionError = null;
		screen = "setup";
		void tick().then(() => window.scrollTo(0, 0));
	}

	onMount(() => {
		const query = new URLSearchParams(window.location.search);
		const media = window.matchMedia("(prefers-reduced-motion: reduce)");
		reducedMotion = media.matches;
		const onMotionChange = (event: MediaQueryListEvent): void => {
			settleActive();
			reducedMotion = event.matches;
		};
		media.addEventListener("change", onMotionChange);

		if (query.get("e2e") === "1") {
			const api: SpaceMonopolyE2EApi = {
				getState: () => game,
				setState: (next) => {
					cancelChoreography();
					game = next;
					frame = idleFrame(game, game.lastRoll);
					actionError = null;
				},
				queueDice: (dice) => {
					diceQueue = [...diceQueue, dice];
				},
				settle: settleActive,
			};
			window.__spaceMonopolyE2E = api;
		}

		return () => {
			media.removeEventListener("change", onMotionChange);
			cancelChoreography();
			delete window.__spaceMonopolyE2E;
		};
	});
</script>

{#if screen === "setup"}
	<SetupScreen onLaunch={startGame} />
{:else}
	<Board
		state={game}
		{frame}
		{choreographing}
		onRoll={startRoll}
		onEndTurn={endTurn}
		onPayEscape={payEscape}
		onNewGame={newGame}
	/>
	{#if actionError}<div class="action-error" role="alert">{actionError}</div>{/if}
{/if}
