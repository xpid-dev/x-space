<script lang="ts">
	import Board from "$lib/components/board/Board.svelte";
	import { ChoreographyDirector, planChoreography, stepDisplayPosition } from "$lib/components/board/choreography";
	import CommandDeck from "$lib/components/hud/CommandDeck.svelte";
	import SetupScreen from "$lib/components/hud/SetupScreen.svelte";
	import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "$lib/engine/game";
	import type { DiceRoll, GameState, Player, RollEvent } from "$lib/engine/types";
	import { onDestroy, onMount } from "svelte";

	let screen = $state<"setup" | "game">("setup");
	let game = $state<GameState | null>(null);
	let displayPositions = $state<number[]>([]);
	let animating = $state(false);
	let diceRolling = $state(false);
	let rollToken = $state(0);
	let narrow = $state(false);
	let reducedMotion = $state(false);
	let diceQueue: DiceRoll[] = [];
	const director = new ChoreographyDirector();

	function parseDiceQueue(): DiceRoll[] {
		const raw = new URLSearchParams(window.location.search).get("dice") ?? "";
		const nums = raw
			.split(",")
			.map((s) => Number(s.trim()))
			.filter((n) => Number.isInteger(n) && n >= 1 && n <= 6);
		const pairs: DiceRoll[] = [];
		for (let i = 0; i + 1 < nums.length; i += 2) {
			const a = nums[i];
			const b = nums[i + 1];
			if (a !== undefined && b !== undefined) pairs.push([a, b]);
		}
		return pairs;
	}

	function launch(playerCount: number) {
		director.cancel();
		game = createGame(playerCount);
		displayPositions = game.players.map(() => 0);
		diceQueue = parseDiceQueue();
		screen = "game";
		animating = false;
		diceRolling = false;
	}

	function displayPlayers(): Player[] {
		if (!game) return [];
		return game.players.map((p) => ({ ...p, position: displayPositions[p.id] ?? p.position }));
	}

	function handleRoll() {
		if (!game || animating || game.hasRolled) return;
		const nextDice = diceQueue.shift();
		let next: GameState;
		try {
			next = nextDice
				? rollDiceAndMove(game, { dice: nextDice })
				: rollDiceAndMove(game, { rng: Math.random });
		} catch {
			return;
		}
		const event = next.events.at(-1);
		if (event?.type !== "roll") {
			game = next;
			return;
		}
		game = next;
		const rollEvent: RollEvent = event;
		animating = true;
		diceRolling = !reducedMotion;
		rollToken++;
		const plan = planChoreography(rollEvent, reducedMotion);
		let current = displayPositions[rollEvent.playerId] ?? rollEvent.from;
		director.start(plan, {
			onStep: (step) => {
				current = stepDisplayPosition(step, current);
				displayPositions = displayPositions.map((pos, id) => (id === rollEvent.playerId ? current : pos));
			},
			onDone: () => {
				animating = false;
				diceRolling = false;
				if (game) displayPositions = game.players.map((p) => p.position);
			},
		});
	}

	function handleEndTurn() {
		if (!game || animating || !game.hasRolled) return;
		game = endTurn(game);
	}

	function handlePay() {
		if (!game || animating || !game.hasRolled) return;
		const active = game.players[game.currentPlayerIndex];
		if (!active?.inBlackHole || active.credits < 50) return;
		game = payBlackHoleEscape(game);
	}

	function handleNewGame() {
		director.cancel();
		screen = "setup";
		game = null;
		animating = false;
		diceRolling = false;
	}

	onMount(() => {
		const mqNarrow = window.matchMedia("(max-width: 640px)");
		const mqMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
		narrow = mqNarrow.matches;
		reducedMotion = mqMotion.matches;
		const onNarrow = (e: MediaQueryListEvent) => (narrow = e.matches);
		const onMotion = (e: MediaQueryListEvent) => (reducedMotion = e.matches);
		mqNarrow.addEventListener("change", onNarrow);
		mqMotion.addEventListener("change", onMotion);
		return () => {
			mqNarrow.removeEventListener("change", onNarrow);
			mqMotion.removeEventListener("change", onMotion);
		};
	});

	onDestroy(() => director.cancel());
</script>

{#if screen === "game" && game}
	<main class="stage" class:narrow>
		{#if narrow}
			<div class="board-area">
				<Board players={displayPlayers()} activePlayerId={game.currentPlayerIndex} settled={!animating} {animating} />
			</div>
			<div class="deck-area">
				<CommandDeck
					{game}
					rolling={diceRolling}
					{animating}
					{rollToken}
					onRoll={handleRoll}
					onEndTurn={handleEndTurn}
					onPay={handlePay}
					onNewGame={handleNewGame}
				/>
			</div>
		{:else}
			<div class="board-area">
				<Board
					players={displayPlayers()}
					activePlayerId={game.currentPlayerIndex}
					settled={!animating}
					{animating}
				>
					{#snippet center()}
						{#if game}
							<CommandDeck
								{game}
								rolling={diceRolling}
								{animating}
								{rollToken}
								onRoll={handleRoll}
								onEndTurn={handleEndTurn}
								onPay={handlePay}
								onNewGame={handleNewGame}
							/>
						{/if}
					{/snippet}
				</Board>
			</div>
		{/if}
	</main>
{:else}
	<SetupScreen onLaunch={launch} />
{/if}

<style>
	.stage {
		height: 100dvh;
		display: flex;
		flex-direction: column;
		padding: clamp(6px, 1.2vw, 14px);
		background: var(--background);
	}
	.board-area {
		flex: 1 1 auto;
		min-height: 0;
	}
	.deck-area {
		flex: 0 1 36dvh;
		min-height: 0;
		margin-top: 8px;
	}
	/* Narrow: give the perimeter more rows so long tile names fit at full
	   height; the deck scrolls internally instead. */
	.stage.narrow .deck-area {
		flex-basis: 30dvh;
	}
</style>
