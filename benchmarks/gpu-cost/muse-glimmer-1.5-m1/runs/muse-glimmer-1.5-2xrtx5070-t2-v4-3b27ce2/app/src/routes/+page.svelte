<script lang="ts">
	import { CHOREO, makeDiceRng, parseDiceQueue } from "$lib/board-geometry.js";
	import Board from "$lib/components/board/Board.svelte";
	import SetupScreen from "$lib/components/SetupScreen.svelte";
	import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "$lib/engine/game.js";
	import type { GameState, MoveEvent } from "$lib/engine/types.js";

	type Screen = "setup" | "board";

	let screen: Screen = $state("setup");
	let game: GameState | null = $state(null);
	let displayPositions: Record<string, number> = $state({});
	let busy = $state(false);
	let rolling = $state(false);
	let highlightIndex: number | null = $state(null);
	let log: string[] = $state([]);
	let generation = 0;
	let timers: ReturnType<typeof setTimeout>[] = [];
	let diceRng: () => number = () => Math.random();

	function cancelTimers(): void {
		for (const timer of timers) clearTimeout(timer);
		timers = [];
	}

	$effect(() => {
		return () => {
			generation++;
			cancelTimers();
		};
	});

	function reducedMotion(): boolean {
		return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	}

	function pushLog(entry: string): void {
		log = [...log.slice(-8), entry];
	}

	function startGame(playerCount: 2 | 3 | 4): void {
		generation++;
		cancelTimers();
		const fresh = createGame(playerCount);
		game = fresh;
		displayPositions = Object.fromEntries(fresh.players.map((p) => [p.id, p.position]));
		log = [`MISSION LAUNCHED · ${playerCount} FLEETS · ${fresh.players[0]?.name} OPENS THE ROUND`];
		busy = false;
		rolling = false;
		highlightIndex = null;
		diceRng = makeDiceRng(typeof window !== "undefined" ? parseDiceQueue(window.location.search) : []);
		screen = "board";
	}

	function describeMove(move: MoveEvent): string {
		if (move.path.length === 0) {
			const player = game?.players.find((p) => p.id === move.playerId);
			if (player?.inBlackHole) return `EVENT HORIZON LOCK — ${player.name} BURNS NO FUEL YET`;
			return `${move.playerId} HELD POSITION AT SECTOR ${move.from}`;
		}
		const parts: string[] = [];
		if (move.earthGrants > 0) parts.push(`Earth Flyby: +${move.earthGrants * 200} CR Mission Grant credited`);
		if (move.warpedFrom !== undefined) parts.push(`Warped via Sector ${move.warpedFrom} → Sector ${(move.warpedFrom + 14) % 28}`);
		if (move.path[move.path.length - 1] === 14) parts.push("Event Horizon lock — roll doubles or burn 50 CR thruster fuel");
		return parts.length > 0 ? parts.join(" · ") : `Advanced to Sector ${move.path[move.path.length - 1]}`;
	}

	function handleRoll(): void {
		if (!game || busy || game.hasRolled) return;
		const next = rollDiceAndMove(game, diceRng);
		if (next === game) return;
		game = next;
		const move = next.lastMove;
		const player = next.players[next.currentPlayerIndex];
		if (!move || !player) return;
		const activeId = player.id;
		pushLog(`${player.name} rolled ${next.lastRoll?.dice.join(" + ")} = ${next.lastRoll?.total}`);
		if (move.path.length > 0) pushLog(describeMove(move));

		if (reducedMotion()) {
			displayPositions = Object.fromEntries(next.players.map((p) => [p.id, p.position]));
			highlightIndex = move.warpedFrom ?? move.path[move.path.length - 1] ?? null;
			return;
		}

		const gen = ++generation;
		busy = true;
		rolling = true;
		cancelTimers();
		const later = (fn: () => void, ms: number) => {
			timers.push(
				setTimeout(() => {
					if (gen === generation) fn();
				}, ms),
			);
		};
		const settled = () => {
			displayPositions = Object.fromEntries(next.players.map((p) => [p.id, p.position]));
			busy = false;
			rolling = false;
			highlightIndex = move.warpedFrom ?? move.path[move.path.length - 1] ?? null;
			if (gen === generation) timers = [];
		};
		// Dice tumble + settle, then tile-by-tile flight.
		later(() => {
			rolling = false;
			move.path.forEach((step, i) => {
				later(() => {
					displayPositions = { ...displayPositions, [activeId]: step };
				}, (i + 1) * CHOREO.stepMs);
			});
			const flightMs = move.path.length * CHOREO.stepMs;
			if (move.warpedFrom !== undefined) {
				const warpFrom = move.warpedFrom;
				// Warp FX overlaps the arrival beat rather than adding to it.
				later(() => {
					displayPositions = { ...displayPositions, [activeId]: player.position };
					highlightIndex = warpFrom;
				}, flightMs);
				later(settled, flightMs + CHOREO.warpMs);
			} else {
				later(settled, flightMs + CHOREO.arrivalMs);
			}
		}, CHOREO.diceMs + CHOREO.diceSettleMs);
	}

	function handleEndTurn(): void {
		if (!game || busy) return;
		const next = endTurn(game);
		game = next;
		const active = next.players[next.currentPlayerIndex];
		if (active) pushLog(`TURN HANDOFF → ${active.name}`);
	}

	function handlePayEscape(): void {
		if (!game || busy) return;
		const next = payBlackHoleEscape(game);
		if (next !== game) {
			game = next;
			pushLog("50 CR thruster fuel burned — ship escapes the Event Horizon");
		}
	}

	function handleNewGame(): void {
		generation++;
		cancelTimers();
		screen = "setup";
		game = null;
		busy = false;
		rolling = false;
	}
</script>

{#if screen === "setup"}
	<SetupScreen onLaunch={startGame} />
{:else if game}
	<Board
		{game}
		{displayPositions}
		{busy}
		{rolling}
		{highlightIndex}
		{log}
		onRoll={handleRoll}
		onEndTurn={handleEndTurn}
		onPayEscape={handlePayEscape}
		onNewGame={handleNewGame}
	/>
{/if}
