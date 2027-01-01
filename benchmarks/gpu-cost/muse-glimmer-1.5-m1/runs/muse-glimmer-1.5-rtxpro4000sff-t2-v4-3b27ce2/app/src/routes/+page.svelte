<script lang="ts">
	import Board from "$lib/components/board/Board.svelte";
	import CommandDeck from "$lib/components/hud/CommandDeck.svelte";
	import SetupScreen from "$lib/components/setup/SetupScreen.svelte";
	import { BOARD_SPACES } from "$lib/engine/board.js";
	import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "$lib/engine/game.js";
	import type { GameState } from "$lib/engine/types.js";
	import {
		ARRIVAL_BEAT_MS,
		DICE_SETTLE_MS,
		DICE_TUMBLE_MS,
		SPECIAL_FX_MS,
		isReducedMotion,
		parseDiceQueue,
		stepDurationMs,
	} from "$lib/view/choreography.js";

	let screen = $state<"setup" | "playing">("setup");
	let game = $state<GameState | null>(null);
	let displayPositions = $state<number[]>([]);
	let diceFaces = $state<readonly [number, number]>([3, 5]);
	let rolling = $state(false);
	let hasRolled = $state(false);
	let animating = $state(false);
	let flyingPlayerId = $state(-1);
	let earthPulse = $state(false);
	let warpIndex = $state(-1);
	let captureIndex = $state(-1);
	let log = $state<string[]>([]);
	let diceQueue: number[][] = [];
	let generation = 0;

	$effect(() => {
		diceQueue = parseDiceQueue(window.location.search);
	});

	function delay(ms: number): Promise<boolean> {
		const gen = generation;
		return new Promise((resolve) => setTimeout(() => resolve(gen === generation), ms));
	}

	function nextRoll(): readonly [number, number] {
		const pair = diceQueue.shift();
		if (pair && pair.length === 2) {
			const a = pair[0];
			const b = pair[1];
			if (a !== undefined && b !== undefined) return [a, b] as const;
		}
		return [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)] as const;
	}

	function launch(playerCount: number) {
		generation++;
		const fresh = createGame(playerCount);
		game = fresh;
		displayPositions = fresh.players.map(() => 0);
		diceFaces = [3, 5];
		hasRolled = false;
		animating = false;
		rolling = false;
		log = [`Mission launched — ${playerCount} commanders. ${fresh.players[0]?.name} opens the ring.`];
		screen = "playing";
	}

	function newGame() {
		generation++;
		screen = "setup";
		game = null;
		displayPositions = [];
		animating = false;
		rolling = false;
		flyingPlayerId = -1;
		earthPulse = false;
		warpIndex = -1;
		captureIndex = -1;
		log = [];
	}

	async function handleRoll() {
		if (!game || animating) return;
		const playerId = game.currentPlayerIndex;
		const playerName = game.players[playerId]?.name ?? "Commander";
		const result = rollDiceAndMove(game, nextRoll);
		game = result.state;
		diceFaces = result.roll;
		hasRolled = true;

		if (isReducedMotion()) {
			displayPositions = result.state.players.map((p) => p.position);
			describeRoll(playerName, result);
			return;
		}

		animating = true;
		rolling = true;
		const stepMs = stepDurationMs(result.path.length, result.warpedFrom !== undefined || result.trapped);
		if (await delay(DICE_TUMBLE_MS + DICE_SETTLE_MS)) {
			rolling = false;
			if (result.passedEarth) earthPulse = true;
			for (const step of result.path) {
				if (!(await delay(stepMs))) return;
				displayPositions[playerId] = step;
				flyingPlayerId = playerId;
			}
			flyingPlayerId = -1;
			if (result.warpedFrom !== undefined) {
				warpIndex = result.warpedFrom;
				if (await delay(SPECIAL_FX_MS)) {
					displayPositions[playerId] = result.state.players[playerId]?.position ?? stepDisplay(playerId);
					warpIndex = -1;
				}
			} else if (result.trapped) {
				captureIndex = 14;
				if (await delay(SPECIAL_FX_MS)) captureIndex = -1;
			} else if (result.path.length > 0) {
				if (!(await delay(ARRIVAL_BEAT_MS))) return;
			}
			earthPulse = false;
			animating = false;
			describeRoll(playerName, result);
		}
	}

	function stepDisplay(playerId: number): number {
		return game?.players[playerId]?.position ?? 0;
	}

	function describeRoll(playerName: string, result: ReturnType<typeof rollDiceAndMove>) {
		const rollText = `${result.roll[0]} + ${result.roll[1]} = ${result.roll[0] + result.roll[1]}`;
		if (result.escaped && result.path.length === 0) {
			log = [...log, `${playerName} rolled ${rollText} — still held by the Event Horizon.`];
		} else if (!result.escaped && result.trapped && result.path.length === 0) {
			log = [...log, `${playerName} rolled ${rollText} — Event Horizon lock holds. Roll doubles or burn 50 CR.`];
		} else if (result.escaped) {
			log = [
				...log,
				`${playerName} escaped the Black Hole (${result.autoPaid > 0 ? `auto-paid ${result.autoPaid} CR` : "doubles"}) and rolled ${rollText}.`,
			];
		} else if (result.trapped) {
			log = [...log, `${playerName} rolled ${rollText} — Event Horizon capture at Sector 14.`];
		} else if (result.warpedFrom !== undefined) {
			log = [
				...log,
				`${playerName} rolled ${rollText} — warped via ${result.warpedFrom === 7 ? "Wormhole Alpha" : "Wormhole Beta"}${result.passedEarth ? " · Earth Flyby +200 CR" : ""}.`,
			];
		} else if (result.passedEarth) {
			log = [...log, `${playerName} rolled ${rollText} — Earth Flyby: +200 CR Mission Grant credited.`];
		} else {
			log = [...log, `${playerName} rolled ${rollText} — advanced to Sector ${result.state.players[result.state.currentPlayerIndex]?.position}.`];
		}
	}

	function handleEndTurn() {
		if (!game || animating) return;
		const leaving = game.players[game.currentPlayerIndex]?.name ?? "Commander";
		game = endTurn(game);
		const next = game.players[game.currentPlayerIndex]?.name ?? "Commander";
		log = [...log, `${leaving} ends turn — ${next} takes command.`];
	}

	function handlePayEscape() {
		if (!game || animating) return;
		const paid = payBlackHoleEscape(game);
		if (!paid) return;
		const playerName = game.players[game.currentPlayerIndex]?.name ?? "Commander";
		game = paid;
		log = [...log, `${playerName} burned 50 CR thruster fuel — free of the Black Hole. Roll to move.`];
	}
</script>

{#if screen === "setup"}
	<SetupScreen onLaunch={launch} />
{:else if game}
	<div class="app">
		<div class="board-wrap">
			<Board
				spaces={BOARD_SPACES}
				players={game.players}
				{displayPositions}
				{flyingPlayerId}
				{earthPulse}
				{warpIndex}
				{captureIndex}
			/>
		</div>
		<div class="hud">
			<CommandDeck
				state={game}
				{diceFaces}
				{rolling}
				{hasRolled}
				{animating}
				{log}
				onRoll={handleRoll}
				onEndTurn={handleEndTurn}
				onPayEscape={handlePayEscape}
				onNewGame={newGame}
			/>
		</div>
	</div>
{/if}

<style>
	.app {
		position: relative;
		height: 100dvh;
		overflow: hidden;
		background: var(--background);
	}
	.board-wrap {
		position: absolute;
		inset: 0;
	}
	/* Center Command Deck occupies the board's center 6x6 void on landscape. */
	.hud {
		position: absolute;
		left: 12.5%;
		right: 12.5%;
		top: 12.5%;
		bottom: 12.5%;
		min-height: 0;
		z-index: 5;
	}
	/* Portrait: board on top, Command Deck in normal document flow below.
	   The page itself scrolls (no 100dvh lock), so every control — NEW
	   GAME and the dispatch log included — is reachable. Board height is
	   budgeted so the wrapped name (up to 3 lines) + wrapped readout
	   (up to 2 lines) + 16px dock fit every ~66px tile. */
	@media (max-aspect-ratio: 1/1) {
		.app {
			display: flex;
			flex-direction: column;
			height: auto;
			min-height: 100dvh;
			overflow: visible;
		}
		.board-wrap {
			position: relative;
			inset: auto;
			flex: 0 0 auto;
			width: 100%;
			height: 65dvh;
		}
		.hud {
			position: static;
			flex: 0 0 auto;
			min-height: 0;
			padding: 0.5rem 0.5rem 1rem;
		}
	}
</style>
