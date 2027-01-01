<script lang="ts">
	import Board from "$lib/components/board/Board.svelte";
	import {
		DICE_SETTLE_MS,
		DICE_TUMBLE_MS,
		arrivalWaitMs,
		planBeats,
		prefersReducedMotion,
	} from "$lib/components/board/choreography.js";
	import CommandDeck from "$lib/components/hud/CommandDeck.svelte";
	import SetupScreen from "$lib/components/setup/SetupScreen.svelte";
	import { installDebugSeam } from "$lib/debug.js";
	import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "$lib/engine/game.js";
	import type { DicePair, GameState, RollResult } from "$lib/engine/types.js";

	let screen = $state<"setup" | "board">("setup");
	let game = $state<GameState | null>(null);
	let displayPositions = $state<number[]>([]);
	let dice = $state<[number, number]>([1, 1]);
	let rolling = $state(false);
	let animating = $state(false);
	let hoppingPlayerId = $state<number | null>(null);
	let arrivingPlayerId = $state<number | null>(null);
	let log = $state<string[]>([]);
	let dockHud = $state(false);
	let generation = 0;
	let timers: ReturnType<typeof setTimeout>[] = [];
	let queuedDice: DicePair | null = null;

	function later(gen: number, ms: number, fn: () => void): void {
		const t = setTimeout(() => {
			if (gen === generation) fn();
		}, ms);
		timers.push(t);
	}
	function clearTimers(): void {
		timers.forEach(clearTimeout);
		timers = [];
		generation++;
	}
	function randomDice(): DicePair {
		return [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)] as DicePair;
	}
	function describe(result: RollResult, playerName: string): string[] {
		const lines: string[] = [`${playerName} rolled ${result.dice.join(" + ")} = ${result.total}`];
		if (result.warped) lines.push(`WARP · Wormhole ${result.warped.from} → Sector ${result.warped.to}`);
		if (result.passedEarth) lines.push(`Earth Flyby: +${result.earthPayouts * 200} CR Mission Grant`);
		if (result.escaped && result.autoPaid) lines.push("Event Horizon auto-burn: 50 CR fuel spent");
		else if (result.escaped) lines.push("Doubles escape from Black Hole");
		else if (result.trapped) lines.push("Event Horizon lock — roll doubles or burn 50 CR thruster fuel");
		return lines;
	}

	function launch(playerCount: number): void {
		clearTimers();
		game = createGame(playerCount);
		displayPositions = game.players.map(() => 0);
		dice = [1, 1];
		rolling = false;
		animating = false;
		hoppingPlayerId = null;
		arrivingPlayerId = null;
		log = [`Mission launched · ${playerCount} commanders on the ring`];
		screen = "board";
	}

	function doRoll(): void {
		if (!game || animating) return;
		const gen = generation;
		const rolled = queuedDice ?? randomDice();
		queuedDice = null;
		const player = game.players[game.currentPlayerIndex];
		if (!player) return;
		// Engine settles synchronously; choreography animates toward it.
		const { state, result } = rollDiceAndMove(game, rolled);
		game = state;
		dice = [rolled[0], rolled[1]];
		log = [...describe(result, player.name).reverse(), ...log].slice(0, 12);
		if (prefersReducedMotion()) {
			displayPositions = state.players.map((p) => p.position);
			return;
		}
		animating = true;
		rolling = true;
		const beats = planBeats(result);
		// Stay-put trapped rolls have path [pos]: still show dice, no flight.
		if (beats.length === 1 && beats[0]?.position === player.position && !result.escaped) {
			later(gen, DICE_TUMBLE_MS + DICE_SETTLE_MS, () => {
				rolling = false;
				animating = false;
			});
			return;
		}
		let cursor = DICE_TUMBLE_MS + DICE_SETTLE_MS;
		beats.forEach((beat, i) => {
			cursor += beat.waitMs;
			later(gen, cursor, () => {
				rolling = false;
				// Remount via the tile's position key replays the hop animation.
				hoppingPlayerId = player.id;
				displayPositions = displayPositions.map((pos, id) => (id === player.id ? beat.position : pos));
				if (i === beats.length - 1 && arrivalWaitMs(result) > 0) {
					arrivingPlayerId = player.id;
					hoppingPlayerId = null;
				}
			});
			if (i === beats.length - 1) {
				later(gen, cursor + arrivalWaitMs(result), () => {
					hoppingPlayerId = null;
					arrivingPlayerId = null;
					displayPositions = state.players.map((p) => p.position);
					animating = false;
				});
			}
		});
	}

	function doEndTurn(): void {
		if (!game || animating) return;
		game = endTurn(game);
	}
	function doEscape(): void {
		if (!game || animating) return;
		game = payBlackHoleEscape(game);
		log = ["Thruster burn: 50 CR fuel spent to escape the Black Hole", ...log];
	}
	function newGame(): void {
		clearTimers();
		screen = "setup";
		game = null;
		animating = false;
		rolling = false;
		hoppingPlayerId = null;
		arrivingPlayerId = null;
	}

	$effect(() => {
		installDebugSeam(
			(d) => (queuedDice = d),
			() => queuedDice,
		);
		const mq = window.matchMedia("(max-width: 560px)");
		const apply = () => (dockHud = mq.matches);
		apply();
		mq.addEventListener("change", apply);
		return () => {
			clearTimers();
			mq.removeEventListener("change", apply);
		};
	});
</script>

{#if screen === "setup"}
	<SetupScreen onLaunch={launch} />
{:else if game}
	<main class="game" class:docked={dockHud}>
		<div class="board-area">
			<Board {game} {displayPositions} {animating} {hoppingPlayerId} {arrivingPlayerId} centerHud={!dockHud}>
				{#if !dockHud}
					<CommandDeck
						state={game}
						{dice}
						{rolling}
						{animating}
						{log}
						onRoll={doRoll}
						onEndTurn={doEndTurn}
						onEscape={doEscape}
						onNewGame={newGame}
					/>
				{/if}
			</Board>
		</div>
		{#if dockHud}
			<CommandDeck
				state={game}
				{dice}
				{rolling}
				{animating}
				{log}
				onRoll={doRoll}
				onEndTurn={doEndTurn}
				onEscape={doEscape}
				onNewGame={newGame}
			/>
		{/if}
	</main>
{/if}

<style>
	.game {
		height: 100dvh;
		padding: 8px;
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
	}
	.board-area { flex: 1; min-height: 0; display: flex; }
	.board-area > :global(*) { flex: 1; min-width: 0; min-height: 0; }
	.game.docked { height: 100dvh; }
	.game.docked .board-area { flex: 1 1 auto; min-height: 340px; }
</style>
