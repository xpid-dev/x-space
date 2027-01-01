<script lang="ts">
	import Board from "$lib/components/board/Board.svelte";
	import { createExpiryGuard, planChoreography } from "$lib/components/board/choreography";
	import CommandDeck from "$lib/components/hud/CommandDeck.svelte";
	import SetupScreen from "$lib/components/SetupScreen.svelte";
	import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "$lib/engine/game";
	import type { GameState, PlayerCount, RollResult } from "$lib/engine/types";

	type Screen = "setup" | "game";

	let screen: Screen = $state("setup");
	let gameState: GameState = $state(createGame(2));
	let displayedPositions: number[] = $state([0, 0]);
	let dice: [number, number] = $state([1, 1]);
	let tumbling = $state(false);
	let animating = $state(false);
	let choreography: "animating" | "settled" = $state("settled");
	let activeTile = $state(-1);
	let flyingPlayerId = $state(-1);
	let warpTile = $state(-1);
	let captureTile = $state(-1);
	let earthFx = $state(false);
	let log: string[] = $state([]);
	let runToken = 0;
	// Independent of runToken: a new roll must never cancel the Earth-flyby
	// badge's pending clear (that latching was REV-1).
	const earthFxGuard = createExpiryGuard();

	// Deterministic E2E seam: ?dice=3,4;2,2 queues faces (floor(rng()*6)+1).
	// Parsed once per page load; exhaustion falls back to Math.random.
	let diceQueue: number[] = [];
	let queueIndex = 0;
	let queueParsed = false;

	function ensureQueue(): void {
		if (queueParsed) return;
		queueParsed = true;
		if (typeof window === "undefined") return;
		const raw = new URLSearchParams(window.location.search).get("dice");
		if (!raw) return;
		try {
			const faces: number[] = [];
			for (const pair of raw.split(";")) {
				for (const part of pair.split(",")) {
					const face = Number(part);
					if (!Number.isInteger(face) || face < 1 || face > 6) throw new Error("bad face");
					faces.push(face);
				}
			}
			diceQueue = faces;
		} catch {
			diceQueue = [];
		}
	}

	function nextRng(): number {
		ensureQueue();
		const face = diceQueue[queueIndex];
		queueIndex += 1;
		if (face === undefined) return Math.random();
		return (face - 1) / 6 + 0.01;
	}

	function sleep(ms: number): Promise<void> {
		return new Promise((resolve) => setTimeout(resolve, ms));
	}

	async function playBeats(result: RollResult): Promise<void> {
		const myRun = ++runToken;
		earthFx = false;
		const reduced =
			typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		const plan = planChoreography(result, reduced);
		animating = true;
		choreography = "animating";
		const playerId = result.state.currentPlayerIndex;
		try {
			for (const beat of plan.beats) {
				if (myRun !== runToken) return;
				if (beat.type === "dice") {
					tumbling = true;
					await sleep(beat.durationMs);
					tumbling = false;
				} else if (beat.type === "step") {
					displayedPositions = displayedPositions.map((pos, i) => (i === playerId ? beat.to : pos));
					activeTile = beat.to;
					flyingPlayerId = playerId;
					await sleep(beat.durationMs);
				} else if (beat.type === "warp") {
					warpTile = beat.from;
					await sleep(beat.durationMs);
					displayedPositions = displayedPositions.map((pos, i) => (i === playerId ? beat.to : pos));
					warpTile = -1;
					activeTile = beat.to;
				} else if (beat.type === "capture") {
					captureTile = 14;
					await sleep(beat.durationMs);
					captureTile = -1;
				} else {
					await sleep(beat.durationMs);
				}
			}
			displayedPositions = result.state.players.map((p) => p.position);
			flyingPlayerId = -1;
			activeTile = -1;
			if (result.earthPayout) {
				earthFx = true;
				const myFx = earthFxGuard.claim();
				setTimeout(() => {
					if (earthFxGuard.isCurrent(myFx)) earthFx = false;
				}, 700);
			}
		} finally {
			if (myRun === runToken) {
				tumbling = false;
				animating = false;
				choreography = "settled";
			}
		}
	}

	function handleRoll(): void {
		if (animating || gameState.hasRolled) return;
		const before = gameState;
		const result = rollDiceAndMove(before, nextRng);
		gameState = result.state;
		dice = result.dice;
		const player = before.players[before.currentPlayerIndex];
		const name = player?.name ?? "Commander";
		if (result.escaped === "doubles") {
			log = [`${name} rolled doubles ${result.dice.join("-")} — Event Horizon escape, moving ${result.dice[0] + result.dice[1]}`];
		} else if (result.escaped === "auto-paid") {
			log = [`${name} auto-paid 50 CR thruster fuel and escaped the Black Hole`];
		} else if (result.path.length === 0 && before.players[before.currentPlayerIndex]?.inBlackHole) {
			log = [`${name} rolled ${result.dice.join("-")} — trapped in the Event Horizon (${result.state.players[before.currentPlayerIndex]?.blackHoleTurns}/2 failed)`];
		} else if (result.warped) {
			log = [`${name} warped via Sector ${result.warped.from} → Sector ${result.warped.to}`];
		} else if (result.trapped) {
			log = [`${name} captured by the Black Hole — roll doubles or burn 50 CR`];
		} else {
			log = [`${name} rolled ${result.dice.join("-")} → Sector ${String(result.to).padStart(2, "0")}`];
		}
		if (result.earthPayout) log = [`Earth Flyby: +200 CR Mission Grant credited to ${name}`, ...log];
		void playBeats(result);
	}

	function handleEndTurn(): void {
		if (animating || !gameState.hasRolled) return;
		gameState = endTurn(gameState);
	}

	function handlePayEscape(): void {
		if (animating || gameState.hasRolled) return;
		gameState = payBlackHoleEscape(gameState);
		log = [`${gameState.players[gameState.currentPlayerIndex]?.name ?? "Commander"} burned 50 CR thruster fuel — Black Hole escape`, ...log];
	}

	function handleLaunch(count: PlayerCount): void {
		runToken += 1;
		earthFxGuard.invalidate();
		gameState = createGame(count);
		displayedPositions = Array.from({ length: count }, () => 0);
		dice = [1, 1];
		tumbling = false;
		animating = false;
		choreography = "settled";
		activeTile = -1;
		flyingPlayerId = -1;
		warpTile = -1;
		captureTile = -1;
		earthFx = false;
		log = [`Mission launched — ${count} commanders on the ring. ${gameState.players[0]?.name ?? ""} to roll.`];
		screen = "game";
	}

	function handleNewGame(): void {
		runToken += 1;
		earthFxGuard.invalidate();
		earthFx = false;
		screen = "setup";
	}
</script>

{#if screen === "setup"}
	<SetupScreen onLaunch={handleLaunch} />
{:else}
	<Board
		{gameState}
		{displayedPositions}
		{activeTile}
		{flyingPlayerId}
		{warpTile}
		{captureTile}
		{earthFx}
		{choreography}
	>
		<CommandDeck
			{gameState}
			{dice}
			{tumbling}
			animating={animating}
			{log}
			onRoll={handleRoll}
			onEndTurn={handleEndTurn}
			onPayEscape={handlePayEscape}
			onNewGame={handleNewGame}
		/>
	</Board>
{/if}
