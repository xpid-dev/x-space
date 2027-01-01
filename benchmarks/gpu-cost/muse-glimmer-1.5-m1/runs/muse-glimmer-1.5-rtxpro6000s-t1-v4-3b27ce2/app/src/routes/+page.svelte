<script lang="ts">
	import GameScreen from "$lib/components/GameScreen.svelte";
	import Setup from "$lib/components/Setup.svelte";
	import { planFlight, timingFor, type FlightFx } from "$lib/choreography";
	import { createGame, endTurn, payBlackHoleFuel, rollDiceAndMove } from "$lib/engine/game";
	import type { GameState, PlayerCount } from "$lib/engine/types";
	import { mulberry32, parseSeed } from "$lib/rng";

	let screen = $state<"setup" | "board">("setup");
	let game = $state<GameState | null>(null);
	let visualPositions = $state<Record<number, number>>({});
	let animating = $state(false);
	let rolling = $state(false);
	let diceFaces = $state<readonly [number, number]>([1, 1]);
	let rollId = $state(0);
	let flightFx = $state<FlightFx | null>(null);
	let generation = 0;

	const seed = parseSeed(typeof window !== "undefined" ? window.location.search : "");
	const rng: () => number = seed !== null ? mulberry32(seed) : Math.random;

	function reducedMotion(): boolean {
		return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	}

	function wait(ms: number): Promise<void> {
		return new Promise((resolve) => setTimeout(resolve, ms));
	}

	function startMatch(count: PlayerCount) {
		generation += 1;
		game = createGame(count);
		visualPositions = Object.fromEntries(game.players.map((p) => [p.id, 0]));
		diceFaces = [1, 1];
		animating = false;
		rolling = false;
		flightFx = null;
		screen = "board";
	}

	async function handleRoll() {
		if (!game || animating || game.phase !== "awaiting-roll") return;
		const active = game.players[game.currentPlayerIndex];
		if (!active) return;
		const pre = active.position;
		const gen = ++generation;
		animating = true;
		rolling = true;
		const next = rollDiceAndMove(game, rng);
		game = next;
		const settled = next.players[next.currentPlayerIndex] ?? active;
		diceFaces = next.lastRoll ?? [1, 1];
		rollId += 1;
		const roll = diceFaces[0] + diceFaces[1];
		const stayedTrapped = settled.position === pre && settled.inBlackHole;
		const plan = planFlight(pre, roll, settled.position);
		const special = plan.warpEntry !== undefined ? "warp" : plan.capture ? "capture" : undefined;
		const timing = timingFor(plan.steps.length, special);
		// Every roll sequences the dice tumble first — including trapped stays
		// that do not move. Reduced motion is the only instant path.
		if (reducedMotion()) {
			visualPositions = Object.fromEntries(next.players.map((p) => [p.id, p.position]));
			rolling = false;
			animating = false;
			return;
		}
		await wait(timing.diceMs);
		if (gen !== generation) return;
		rolling = false;
		if (stayedTrapped) {
			visualPositions = Object.fromEntries(next.players.map((p) => [p.id, p.position]));
			animating = false;
			return;
		}
		for (const [i, step] of plan.steps.entries()) {
			if (gen !== generation) return;
			visualPositions = { ...visualPositions, [active.id]: step };
			flightFx = { playerId: active.id, kind: "hop", key: rollId * 100 + i, ms: timing.stepMs, bankDeg: bankFor(step) };
			await wait(timing.stepMs);
		}
		if (gen !== generation) return;
		if (plan.warpEntry !== undefined) {
			// Streak from the entry wormhole, then land with a shockwave pulse.
			flightFx = { playerId: active.id, kind: "warp", key: rollId * 100 + 90, ms: timing.specialMs };
			await wait(timing.specialMs);
			if (gen !== generation) return;
			visualPositions = Object.fromEntries(next.players.map((p) => [p.id, p.position]));
			flightFx = { playerId: active.id, kind: "warp-arrive", key: rollId * 100 + 91, ms: timing.arrivalMs };
		} else if (plan.capture) {
			flightFx = { playerId: active.id, kind: "capture", key: rollId * 100 + 90, ms: timing.specialMs };
			await wait(timing.specialMs);
			if (gen !== generation) return;
			visualPositions = Object.fromEntries(next.players.map((p) => [p.id, p.position]));
			flightFx = { playerId: active.id, kind: "hop", key: rollId * 100 + 91, ms: timing.arrivalMs };
		}
		await wait(timing.arrivalMs);
		if (gen !== generation) return;
		flightFx = null;
		animating = false;
	}

	function handleEndTurn() {
		if (!game || animating) return;
		game = endTurn(game);
	}

	function handlePayFuel() {
		if (!game || animating) return;
		game = payBlackHoleFuel(game);
	}

	/** Bank toward the heading implied by the tile's side of the ring. */
	function bankFor(index: number): number {
		if (index >= 15 && index <= 20) return 10; // top edge, travelling east
		if (index >= 22 || index === 0) return -6; // right edge / Earth corner, travelling south
		if (index >= 8 && index <= 13) return -10; // left edge, travelling north
		return 6; // bottom edge, travelling west
	}

	function handleNewGame() {
		generation += 1;
		animating = false;
		rolling = false;
		flightFx = null;
		game = null;
		screen = "setup";
	}
</script>

{#if screen === "setup" || !game}
	<Setup onStart={startMatch} />
{:else}
	<GameScreen
		state={game}
		{visualPositions}
		{animating}
		{rolling}
		{flightFx}
		reducedMotion={reducedMotion()}
		{diceFaces}
		{rollId}
		onRoll={handleRoll}
		onEndTurn={handleEndTurn}
		onPayFuel={handlePayFuel}
		onNewGame={handleNewGame}
	/>
{/if}
