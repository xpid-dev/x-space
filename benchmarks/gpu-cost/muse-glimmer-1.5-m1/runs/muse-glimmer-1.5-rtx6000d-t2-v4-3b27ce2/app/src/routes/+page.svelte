<script lang="ts">
	import Board from "$lib/components/board/Board.svelte";
	import SetupScreen from "$lib/components/hud/SetupScreen.svelte";
	import {
		createGame,
		endTurn,
		payBlackHoleEscape,
		rollDiceAndMove,
	} from "$lib/engine/game";
	import type { GameEvent, GameState } from "$lib/engine/types";

	type Fx = { type: "warp" | "capture"; index: number } | null;

	let screen = $state<"setup" | "board">("setup");
	let game = $state<GameState | null>(null);
	let displayPositions = $state<number[]>([]);
	let dice = $state<readonly [number, number] | null>(null);
	let rolling = $state(false);
	let busy = $state(false);
	let fx = $state<Fx>(null);
	let log = $state<string[]>([]);
	let diceQueue = $state<number[]>([]);
	let generation = 0;

	function parseDiceQueue(): void {
		diceQueue = [];
		if (typeof window === "undefined") return;
		const raw = new URLSearchParams(window.location.search).get("dice");
		if (!raw) return;
		const values = raw
			.split(",")
			.map((part) => Number(part.trim()))
			.filter((v) => Number.isInteger(v) && v >= 1 && v <= 6);
		// Only complete pairs are usable.
		diceQueue = values.slice(0, values.length - (values.length % 2));
	}

	function sleep(ms: number, gen: number): Promise<boolean> {
		if (ms <= 0) return Promise.resolve(generation === gen);
		return new Promise((resolve) => {
			setTimeout(() => resolve(generation === gen), ms);
		});
	}

	function prefersReducedMotion(): boolean {
		return (
			typeof window !== "undefined" &&
			window.matchMedia("(prefers-reduced-motion: reduce)").matches
		);
	}

	function describeEvents(events: GameEvent[]): string[] {
		return events.map((event) => {
			switch (event.type) {
				case "earth-grant":
					return "Earth Flyby: +200 CR Mission Grant credited";
				case "wormhole":
					return `Warped via Wormhole ${event.from === 7 ? "Alpha" : "Beta"} -> Sector ${String(event.to).padStart(2, "0")}`;
				case "trapped":
					return "Event Horizon lock - roll doubles or burn 50 CR thruster fuel";
				case "escaped":
					return event.method === "doubles"
						? "Doubles! Thrusters clear the Event Horizon"
						: `Black Hole escape paid (50 CR, ${event.method})`;
			}
		});
	}

	function launch(playerCount: 2 | 3 | 4): void {
		generation += 1;
		const fresh = createGame(playerCount);
		game = fresh;
		displayPositions = fresh.players.map(() => 0);
		dice = null;
		rolling = false;
		busy = false;
		fx = null;
		log = [`Mission launched. ${fresh.players[0]?.name ?? ""} has the conn.`];
		parseDiceQueue();
		screen = "board";
	}

	async function handleRoll(): Promise<void> {
		if (!game || busy) return;
		const current = game;
		const moverIndex = current.currentPlayerIndex;
		const mover = current.players[moverIndex];
		if (!mover) return;
		busy = true;
		const gen = ++generation;

		let rollOpts: { dice: readonly [number, number] } | { rng: () => number };
		if (diceQueue.length >= 2) {
			rollOpts = { dice: [diceQueue[0] as number, diceQueue[1] as number] };
			diceQueue = diceQueue.slice(2);
		} else {
			rollOpts = { rng: () => Math.random() };
		}
		const result = rollDiceAndMove(current, rollOpts);
		game = result.state;
		dice = result.dice;
		log = [
			`${mover.name} rolls ${result.dice[0]} + ${result.dice[1]} = ${result.dice[0] + result.dice[1]}`,
			...describeEvents(result.events),
			...log,
		].slice(0, 40);

		if (prefersReducedMotion()) {
			displayPositions = result.state.players.map((p) => p.position);
			busy = false;
			return;
		}

		rolling = true;
		if (!(await sleep(650, gen))) return;
		rolling = false;
		if (result.path.length === 0) {
			// Trapped non-double: no flight.
			busy = false;
			return;
		}
		for (const step of result.path) {
			displayPositions = displayPositions.map((pos, id) =>
				id === moverIndex ? step : pos,
			);
			if (!(await sleep(170, gen))) return;
		}
		const warp = result.events.find((e) => e.type === "wormhole");
		if (warp) {
			// Warp beat overlaps the final hop (750ms nominal).
			fx = { type: "warp", index: warp.from };
			if (!(await sleep(580, gen))) return;
			displayPositions = displayPositions.map((pos, id) =>
				id === moverIndex ? warp.to : pos,
			);
			fx = { type: "warp", index: warp.to };
			if (!(await sleep(170, gen))) return;
			fx = null;
		} else if (result.events.some((e) => e.type === "trapped")) {
			fx = { type: "capture", index: 14 };
			if (!(await sleep(700, gen))) return;
			fx = null;
		} else if (!(await sleep(200, gen))) {
			return;
		}
		busy = false;
	}

	function handleEndTurn(): void {
		if (!game || busy) return;
		const next = endTurn(game);
		game = next;
		displayPositions = next.players.map((p) => p.position);
		const who = next.players[next.currentPlayerIndex];
		if (who) log = [`${who.name} takes the conn.`, ...log].slice(0, 40);
	}

	function handlePayEscape(): void {
		if (!game || busy) return;
		const next = payBlackHoleEscape(game);
		if (next === game) return;
		game = next;
		log = ["Thruster fuel burned: Black Hole escape (50 CR).", ...log].slice(0, 40);
	}

	function handleNewGame(): void {
		generation += 1;
		busy = false;
		rolling = false;
		fx = null;
		game = null;
		screen = "setup";
	}
</script>

{#if screen === "setup"}
	<SetupScreen onLaunch={launch} />
{:else if game}
	<Board
		{game}
		{displayPositions}
		{dice}
		{rolling}
		{busy}
		{fx}
		{log}
		onRoll={handleRoll}
		onEndTurn={handleEndTurn}
		onPayEscape={handlePayEscape}
		onNewGame={handleNewGame}
	/>
{/if}
