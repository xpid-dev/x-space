<script lang="ts">
	import Board from "$lib/components/board/Board.svelte";
	import SetupScreen from "$lib/components/SetupScreen.svelte";
	import { planChoreography } from "$lib/choreography";
	import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "$lib/engine/game";
	import type { GameState, RollResult } from "$lib/engine/types";
	import { onMount } from "svelte";

	let screen = $state<"setup" | "board">("setup");
	let game = $state<GameState | null>(null);
	let displayPositions = $state<Record<number, number>>({});
	let displayDice = $state<readonly [number, number] | null>(null);
	let highlightPosition = $state<number | null>(null);
	let tumbling = $state(false);
	let animating = $state(false);
	let log = $state<string[]>([]);
	let generation = 0;
	let timers: ReturnType<typeof setTimeout>[] = [];
	let reducedMotion = $state(false);
	let diceQueue: [number, number][] = [];

	function parseDiceQueue(): void {
		const raw = new URLSearchParams(window.location.search).get("dice");
		if (!raw) return;
		for (const part of raw.split(";")) {
			const pair = part.split(",").map(Number);
			if (pair.length === 2 && pair.every((n) => Number.isInteger(n) && n >= 1 && n <= 6)) {
				diceQueue.push(pair as [number, number]);
			}
		}
	}

	onMount(() => {
		parseDiceQueue();
		reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	});

	function cancelTimers(): void {
		for (const t of timers) clearTimeout(t);
		timers = [];
	}

	function later(ms: number, fn: () => void, gen: number): void {
		if (reducedMotion || ms <= 0) { fn(); return; }
		timers.push(setTimeout(() => { if (gen === generation) fn(); }, ms));
	}

	function describe(result: RollResult): string[] {
		const lines: string[] = [];
		for (const e of result.events) {
			if (e.type === "earth-grant") lines.push("Earth Flyby: +200 CR Mission Grant credited");
			if (e.type === "wormhole-warp") lines.push(`Warped via Wormhole → Sector ${String(e.to).padStart(2, "0")}`);
			if (e.type === "blackhole-capture") lines.push("Event Horizon lock — roll doubles or burn 50 CR thruster fuel");
			if (e.type === "blackhole-escape") lines.push(e.method === "doubles" ? "Doubles! Thrusters free the ship" : "Thruster fuel burn: escaped the Event Horizon");
			if (e.type === "blackhole-stay") lines.push(`Event Horizon holds — attempt ${e.attempt} of 3`);
		}
		return lines;
	}

	function launch(count: 2 | 3 | 4): void {
		generation++;
		cancelTimers();
		const fresh = createGame(count);
		game = fresh;
		displayPositions = Object.fromEntries(fresh.players.map((p) => [p.id, p.position]));
		displayDice = null;
		highlightPosition = null;
		animating = false;
		log = [`Fleet launched. ${fresh.players[0]?.name} has the conn.`];
		screen = "board";
	}

	function handleRoll(): void {
		if (!game || animating || game.rolledThisTurn) return;
		const current = game;
		const nextDice = diceQueue.shift();
		const result = rollDiceAndMove(current, nextDice, () => Math.random());
		const gen = ++generation;
		game = result.state; // engine settles synchronously; view animates toward it
		const activeId = current.players[current.currentPlayerIndex]?.id ?? 0;
		const hasEffect = result.events.some((e) => e.type === "wormhole-warp" || e.type === "blackhole-capture");
		const plan = planChoreography(result.path.length, hasEffect);
		log = [...describe(result), ...log].slice(0, 6);

		if (reducedMotion) {
			displayDice = result.dice;
			tumbling = false;
			displayPositions = Object.fromEntries(result.state.players.map((p) => [p.id, p.position]));
			return;
		}
		animating = true;
		tumbling = true;
		displayDice = result.dice;
		result.path.forEach((pos, i) => {
			later(plan.hopTimes[i] as number, () => {
				displayPositions = { ...displayPositions, [activeId]: pos };
				highlightPosition = pos;
			}, gen);
		});
		// Warp / capture / arrival beat starts on the last hop's landing
		// (plan.finalMs) and settles on the final engine position.
		const settle = () => {
			displayPositions = Object.fromEntries(result.state.players.map((p) => [p.id, p.position]));
			highlightPosition = null;
			tumbling = false;
			animating = false;
		};
		later(plan.finalMs, settle, gen);
		// Fallback guard so animating can never stick if a beat is skipped.
		later(plan.finalMs + 50, settle, gen);
	}

	function handleEndTurn(): void {
		if (!game || animating) return;
		highlightPosition = null;
		game = endTurn(game);
		displayPositions = Object.fromEntries(game.players.map((p) => [p.id, p.position]));
	}

	function handlePay(): void {
		if (!game || animating) return;
		game = payBlackHoleEscape(game);
		log = ["Thruster fuel burn: escaped the Event Horizon", ...log].slice(0, 6);
	}
</script>

{#if screen === "setup"}
	<SetupScreen onLaunch={launch} />
{:else if game}
	<Board
		{game}
		{displayPositions}
		{highlightPosition}
		{displayDice}
		{tumbling}
		{animating}
		{log}
		onRoll={handleRoll}
		onEndTurn={handleEndTurn}
		onPay={handlePay}
		onNewGame={() => { generation++; cancelTimers(); screen = "setup"; }}
	/>
{/if}
