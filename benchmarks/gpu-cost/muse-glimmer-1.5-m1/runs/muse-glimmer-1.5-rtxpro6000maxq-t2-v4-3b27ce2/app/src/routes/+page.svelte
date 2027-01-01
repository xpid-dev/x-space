<script lang="ts">
	import Board from "$lib/components/board/Board.svelte";
	import { planChoreography } from "$lib/components/board/choreography";
	import CommandDeck from "$lib/components/hud/CommandDeck.svelte";
	import SetupScreen from "$lib/components/SetupScreen.svelte";
	import { createGame, endTurn, payBlackHoleFuel, rollDiceAndMove } from "$lib/engine/game";
	import type { DiceRoller, GameState, RollEffect } from "$lib/engine/types";

	type Screen = "setup" | "game";

	let screen = $state<Screen>("setup");
	let game = $state<GameState | null>(null);
	let displayPositions = $state<number[]>([]);
	let animating = $state(false);
	let diceValues = $state<readonly [number, number]>([1, 1]);
	let diceRolling = $state(false);
	let diceSpin = $state(0);
	let fxSpace = $state<number | null>(null);
	let fxKind = $state<"warp" | "trapped" | "earth" | null>(null);
	let diceQueue: number[] = [];
	let generation = 0;

	function parseDiceQueue(): void {
		diceQueue = [];
		const raw = new URLSearchParams(window.location.search).get("dice");
		if (!raw) return;
		for (const part of raw.split(",")) {
			const n = Number(part.trim());
			if (Number.isInteger(n) && n >= 1 && n <= 6) diceQueue.push(n);
		}
	}

	function nextDice(): [number, number] {
		const take = () => diceQueue.shift() ?? 1 + Math.floor(Math.random() * 6);
		return [take(), take()];
	}

	const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
	const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

	function launch(playerCount: 2 | 3 | 4): void {
		generation++;
		game = createGame(playerCount);
		displayPositions = game.players.map(() => 0);
		diceValues = [1, 1];
		diceRolling = false;
		fxSpace = null;
		fxKind = null;
		animating = false;
		parseDiceQueue();
		screen = "game";
	}

	async function handleRoll(): Promise<void> {
		if (!game || animating || game.phase !== "awaiting-roll") return;
		const gen = ++generation;
		const roller: DiceRoller = () => nextDice();
		const result = rollDiceAndMove(game, roller);
		if (!result.accepted || !result.dice) return;
		const playerId = game.currentPlayerIndex;
		const settled = result.state.players[playerId];
		if (!settled) return;
		game = result.state;
		const roll = result.dice[0] + result.dice[1];
		const warpEffect = result.effects.find((e): e is Extract<RollEffect, { type: "warp" }> => e.type === "warp");
		const trapped = result.effects.some((e) => e.type === "trapped");
		const earthGrant = result.effects.some((e) => e.type === "earth-grant");
		diceValues = result.dice;
		const plan = planChoreography(roll, warpEffect !== undefined, reducedMotion());
		if (plan.diceMs === 0) {
			displayPositions = result.state.players.map((p) => p.position);
			return;
		}
		animating = true;
		diceRolling = true;
		diceSpin++;
		await delay(plan.diceMs);
		if (gen !== generation) return;
		diceRolling = false;
		await delay(plan.settleMs);
		if (gen !== generation) return;
		for (const pos of result.path) {
			if (gen !== generation) return;
			displayPositions[playerId] = pos;
			await delay(plan.stepMs);
		}
		if (gen !== generation) return;
		if (warpEffect) {
			fxSpace = warpEffect.from;
			fxKind = "warp";
			await delay(plan.warpMs);
			if (gen !== generation) return;
			displayPositions[playerId] = warpEffect.to;
			fxSpace = warpEffect.to;
			await delay(120);
			if (gen !== generation) return;
		} else if (trapped) {
			fxSpace = 14;
			fxKind = "trapped";
			await delay(plan.trappedMs);
			if (gen !== generation) return;
		} else if (earthGrant) {
			fxSpace = 0;
			fxKind = "earth";
			await delay(plan.arrivalMs);
			if (gen !== generation) return;
		} else {
			await delay(plan.arrivalMs);
			if (gen !== generation) return;
		}
		fxSpace = null;
		fxKind = null;
		displayPositions = result.state.players.map((p) => p.position);
		animating = false;
	}

	function handleEndTurn(): void {
		if (!game || animating) return;
		const result = endTurn(game);
		if (result.accepted) game = result.state;
	}

	function handlePayFuel(): void {
		if (!game || animating) return;
		const result = payBlackHoleFuel(game);
		if (result.accepted) game = result.state;
	}
</script>

{#if screen === "setup" || !game}
	<SetupScreen onLaunch={launch} />
{:else}
	<Board
		players={game.players}
		{displayPositions}
		activePlayerId={game.currentPlayerIndex}
		{animating}
		{fxSpace}
		{fxKind}
	>
		<CommandDeck
			{game}
			{animating}
			{diceValues}
			{diceRolling}
			{diceSpin}
			onRoll={handleRoll}
			onEndTurn={handleEndTurn}
			onPayFuel={handlePayFuel}
			onNewGame={() => launch(game ? (game.players.length as 2 | 3 | 4) : 2)}
		/>
	</Board>
{/if}
