<script lang="ts">
	import Board from "$lib/components/board/Board.svelte";
	import Setup from "$lib/components/Setup.svelte";
	import {
		CAPTURE_MS,
		WARP_MS,
		delay,
		prefersReducedMotion,
		turnPacing,
	} from "$lib/choreography";
	import { nextDice, parseDiceParam, type DicePair } from "$lib/dice-seam";
	import {
		BLACK_HOLE_FUEL,
		createGame,
		endTurn,
		payBlackHoleEscape,
		rollDiceAndMove,
	} from "$lib/engine/game";
	import type { GameState } from "$lib/engine/types";

	let screen = $state<"setup" | "board">("setup");
	let game = $state<GameState | undefined>(undefined);
	let displayPositions = $state<Record<number, number>>({});
	let dice = $state<readonly [number, number]>([1, 1]);
	let rolling = $state(false);
	let animating = $state(false);
	let hopPlayerId = $state<number | null>(null);
	let highlights = $state<Record<number, "warp" | "capture" | "earth">>({});
	let log = $state<string[]>([]);
	let earthPulse = $state(false);

	let generation = 0;
	let diceQueue: DicePair[] = [];
	let queueParsed = false;

	$effect(() => {
		if (!queueParsed) {
			queueParsed = true;
			diceQueue = parseDiceParam(window.location.search);
		}
		// Cancel in-flight choreography on unmount.
		return () => {
			generation += 1;
		};
	});

	function positionsOf(state: GameState): Record<number, number> {
		return Object.fromEntries(state.players.map((p) => [p.id, p.position]));
	}

	function launch(playerCount: 2 | 3 | 4) {
		generation += 1;
		const state = createGame(playerCount);
		game = state;
		displayPositions = positionsOf(state);
		dice = [1, 1];
		rolling = false;
		animating = false;
		hopPlayerId = null;
		highlights = {};
		earthPulse = false;
		log = [`Mission launched — ${playerCount} commanders on the ring. ${state.players[0]?.name ?? ""} has the conn.`];
		screen = "board";
	}

	function describe(result: ReturnType<typeof rollDiceAndMove>): string {
		const player = result.state.players[result.state.currentPlayerIndex];
		const name = player?.name ?? "Ship";
		if (result.stillTrapped) return `${name} holds in the Event Horizon — roll doubles or burn ${BLACK_HOLE_FUEL} CR.`;
		if (result.trapped) return `${name} captured by the Black Hole — Event Horizon lock.`;
		if (result.warped) {
			const dest = result.state.players[result.state.currentPlayerIndex];
			return `${name} warped via Wormhole ${result.warpFrom === 7 ? "Alpha" : "Beta"} → Sector ${result.warpTo}${result.passedEarth ? " · Earth Flyby +200 CR" : ""} (now Sector ${dest?.position ?? result.to}).`;
		}
		if (result.escapedByDoubles) return `${name} escaped the Black Hole on doubles and flew to Sector ${result.to}.`;
		if (result.autoPaid) return `${name} auto-paid ${BLACK_HOLE_FUEL} CR thruster fuel and flew to Sector ${result.to}.`;
		return `${name} rolled ${result.dice[0]}+${result.dice[1]} → Sector ${result.to}${result.passedEarth ? " · Earth Flyby +200 CR" : ""}.`;
	}

	async function handleRoll() {
		if (!game || animating) return;
		const gen = generation;
		const stale = () => gen !== generation;
		const pair = nextDice(diceQueue);
		const result = rollDiceAndMove(game, pair ?? undefined, () => Math.random());
		const playerId = game.players[game.currentPlayerIndex]?.id;
		if (playerId === undefined) return;
		dice = result.dice;
		rolling = true;
		animating = true;
		log = [...log, `Dice ${result.dice[0]} + ${result.dice[1]} — ${result.dice[0] === result.dice[1] ? "doubles!" : "steady."}`];

		if (prefersReducedMotion()) {
			game = result.state;
			displayPositions = positionsOf(result.state);
			rolling = false;
			animating = false;
			log = [...log, describe(result)];
			return;
		}

		const specialMs = result.warped ? WARP_MS : result.trapped ? CAPTURE_MS : 0;
		const pacing = turnPacing(result.steps.length, specialMs);
		await delay(pacing.diceTumbleMs);
		if (stale()) return;
		rolling = false;
		await delay(pacing.diceSettleMs);
		if (stale()) return;

		if (result.stillTrapped) {
			game = result.state;
			animating = false;
			log = [...log, describe(result)];
			return;
		}

		if (result.passedEarth && !result.warped) earthPulse = true;
		hopPlayerId = playerId;
		for (const step of result.steps) {
			displayPositions = { ...displayPositions, [playerId]: step };
			await delay(pacing.stepMs);
			if (stale()) return;
		}
		hopPlayerId = null;
		if (result.warped && result.warpFrom !== null) {
			highlights = { [result.warpFrom]: "warp" };
			if (result.passedEarth) earthPulse = true;
			await delay(pacing.specialMs);
			if (stale()) return;
			displayPositions = { ...displayPositions, [playerId]: result.to };
			highlights = {};
		}
		if (result.trapped) {
			highlights = { 14: "capture" };
			await delay(pacing.specialMs);
			if (stale()) return;
			highlights = {};
		}
		await delay(pacing.arrivalMs);
		if (stale()) return;
		earthPulse = false;
		game = result.state;
		displayPositions = positionsOf(result.state);
		animating = false;
		log = [...log, describe(result)];
	}

	function handleEndTurn() {
		if (!game || animating) return;
		game = endTurn(game);
		const next = game.players[game.currentPlayerIndex];
		if (next) log = [...log, `Handoff — ${next.name} takes the conn.`];
	}

	function handlePay() {
		if (!game || animating) return;
		const result = payBlackHoleEscape(game);
		if (!result.paid) return;
		game = result.state;
		const player = game.players[game.currentPlayerIndex];
		if (player) log = [...log, `${player.name} burned ${BLACK_HOLE_FUEL} CR thruster fuel and slipped the Event Horizon.`];
	}

	function newGame() {
		generation += 1;
		screen = "setup";
		game = undefined;
		rolling = false;
		animating = false;
		hopPlayerId = null;
		highlights = {};
		earthPulse = false;
	}
</script>

{#if screen === "setup" || !game}
	<Setup onLaunch={launch} />
{:else}
	<div class="game-shell">
		<Board
			{game}
			{displayPositions}
			{hopPlayerId}
			{highlights}
			{dice}
			{rolling}
			{animating}
			{log}
			{earthPulse}
			onRoll={() => void handleRoll()}
			onEndTurn={handleEndTurn}
			onPay={handlePay}
			onNewGame={newGame}
		/>
	</div>
{/if}

<style>
	.game-shell {
		height: 100dvh;
		padding: 0.5rem;
		box-sizing: border-box;
	}
	@media (max-width: 480px) {
		.game-shell {
			padding: 0.25rem;
		}
	}
</style>
