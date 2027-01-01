<script lang="ts">
	import { onMount } from "svelte";
	import Board from "$lib/components/board/Board.svelte";
	import CommandDeck from "$lib/components/hud/CommandDeck.svelte";
	import SetupScreen from "$lib/components/SetupScreen.svelte";
	import {
		ARRIVAL_MS,
		CAPTURE_BEAT_MS,
		DICE_TUMBLE_MS,
		STEP_MS,
		WARP_BEAT_MS,
	} from "$lib/choreography";
	import { buildDiceRoller } from "$lib/diceSource";
	import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "$lib/engine/game";
	import type { DiceRoller, GameState } from "$lib/engine/types";

	// Choreography pacing (DESIGN-BRIEF §5): constants live in
	// $lib/choreography so the <=3.2s worst-case budget is unit-tested
	// against the engine's longest (13-entry warp) path. Reduced motion
	// collapses every beat to 0ms.

	let screen = $state<"setup" | "game">("setup");
	let game = $state<GameState | null>(null);
	let displayPositions = $state<number[]>([]);
	let animating = $state(false);
	let rolling = $state(false);
	let settled = $state(true);
	let log = $state<string[]>([]);
	let reducedMotion = $state(false);
	let roller: DiceRoller | null = null;
	let generation = 0;

	const sleep = (ms: number) =>
		new Promise<void>((resolve) => setTimeout(resolve, ms));

	$effect(() => {
		const query = window.matchMedia("(prefers-reduced-motion: reduce)");
		const update = () => (reducedMotion = query.matches);
		update();
		query.addEventListener("change", update);
		return () => query.removeEventListener("change", update);
	});

	onMount(() => () => {
		generation += 1;
	});

	function launch(playerCount: 2 | 3 | 4) {
		generation += 1;
		roller = buildDiceRoller(window.location.search);
		game = createGame(playerCount);
		displayPositions = game.players.map(() => 0);
		log = [`${game.players[0]?.name ?? "Fleet"} opens the mission. All ships docked at Earth.`];
		settled = true;
		screen = "game";
	}

	function backToSetup() {
		generation += 1;
		roller = null;
		game = null;
		screen = "setup";
		animating = false;
		rolling = false;
		settled = true;
	}

	async function handleRoll() {
		if (!game || !roller || animating || game.rolledThisTurn) return;
		const myGeneration = generation;
		const next = rollDiceAndMove(game, roller);
		game = next;
		const move = next.lastMove;
		if (!move) return;
		const playerIndex = next.currentPlayerIndex;
		const player = next.players[playerIndex];
		if (!player) return;

		if (reducedMotion) {
			displayPositions = next.players.map((p) => p.position);
			return;
		}

		animating = true;
		settled = false;
		rolling = true;
		await sleep(DICE_TUMBLE_MS);
		if (myGeneration !== generation) return;
		rolling = false;

		displayPositions[playerIndex] = move.from;
		for (let i = 0; i < move.path.length; i++) {
			const target = move.path[i];
			if (target === undefined) continue;
			displayPositions[playerIndex] = target;
			const isWarpEntry = move.warpedFrom !== null && target === move.warpedFrom;
			await sleep(STEP_MS + (isWarpEntry ? WARP_BEAT_MS : 0));
			if (myGeneration !== generation) return;
		}
		await sleep(ARRIVAL_MS + (move.trapped ? CAPTURE_BEAT_MS : 0));
		if (myGeneration !== generation) return;
		displayPositions = next.players.map((p) => p.position);
		animating = false;
		settled = true;

		if (move.trapped && !move.escaped) {
			log = [...log, `${player.name} locked in the Event Horizon at Sector 14.`];
		} else if (move.escaped) {
			log = [...log, `${player.name} escaped the Black Hole.`];
		} else if (move.warpedFrom !== null) {
			log = [...log, `${player.name} warped via Wormhole ${move.warpedFrom === 7 ? "Alpha" : "Beta"} → Sector ${player.position}.`];
		} else if (move.earthBonus) {
			log = [...log, `${player.name}: Earth Flyby — +200 CR Mission Grant credited.`];
		}
	}

	function handleEndTurn() {
		if (!game || animating) return;
		const next = endTurn(game);
		game = next;
		const nextPlayer = next.players[next.currentPlayerIndex];
		if (nextPlayer) log = [...log, `${nextPlayer.name} takes the helm.`];
	}

	function handlePayEscape() {
		if (!game) return;
		const next = payBlackHoleEscape(game);
		if (next !== game) {
			game = next;
			const player = next.players[next.currentPlayerIndex];
			if (player) log = [...log, `${player.name} burned 50 CR thruster fuel to escape.`];
		}
	}
</script>

{#if screen === "setup"}
	<SetupScreen onLaunch={launch} />
{:else if game}
	<div class="game-shell">
		<Board {game} {displayPositions} {settled}>
			<CommandDeck
				{game}
				{animating}
				{rolling}
				{reducedMotion}
				{log}
				onRoll={handleRoll}
				onEndTurn={handleEndTurn}
				onPayEscape={handlePayEscape}
				onNewGame={backToSetup}
			/>
		</Board>
	</div>
{/if}

<style>
	.game-shell {
		height: 100dvh;
		padding: clamp(0.25rem, 1vw, 0.75rem);
		box-sizing: border-box;
		background:
			radial-gradient(circle at 50% 0%, rgba(75, 225, 255, 0.07), transparent 55%),
			var(--background);
	}
</style>
