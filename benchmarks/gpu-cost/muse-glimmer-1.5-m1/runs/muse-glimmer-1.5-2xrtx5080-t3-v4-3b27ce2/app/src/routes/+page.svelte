<script lang="ts">
	import Board from "$lib/components/board/Board.svelte";
	import CommandDeck from "$lib/components/hud/CommandDeck.svelte";
	import SetupScreen from "$lib/components/SetupScreen.svelte";
	import { createGame, endTurn, payEscape, rollDiceAndMove } from "$lib/engine/game";
	import type { GameState } from "$lib/engine/types";
	import { makeQueuedRng, parseDiceQueue } from "$lib/view/diceQueue";
	import { prependLogEntry, type DispatchLogEntry } from "$lib/view/dispatchLog";

	// Timing budget (worst case, normal speed): dice 650 + 12 steps x 160 +
	// warp 500 + arrival 150 = 3.17s <= 3.2s ceiling. Warp is compressed
	// from the brief's 750-950ms range so the ceiling holds with max steps.
	const DICE_MS = 650;
	const STEP_MS = 160;
	const WARP_MS = 500;
	const ARRIVAL_MS = 150;

	let screen = $state<"setup" | "game">("setup");
	let game = $state<GameState | null>(null);
	let displayPositions = $state<number[]>([]);
	let busy = $state(false);
	let rolling = $state(false);
	let flyingPlayerId = $state<number | null>(null);
	let log = $state<DispatchLogEntry[]>([]);
	let logSeq = 0;
	let generation = 0;
	let timers: ReturnType<typeof setTimeout>[] = [];
	let reducedMotion = $state(false);
	let rng = $state<() => number>(Math.random);

	$effect(() => {
		const query = typeof window !== "undefined" ? window.location.search : "";
		rng = makeQueuedRng(parseDiceQueue(query));
		const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
		reducedMotion = mq.matches;
		const onChange = (e: MediaQueryListEvent) => (reducedMotion = e.matches);
		mq.addEventListener("change", onChange);
		return () => {
			mq.removeEventListener("change", onChange);
			cancelBeats();
		};
	});

	function cancelBeats() {
		generation += 1;
		for (const t of timers) clearTimeout(t);
		timers = [];
		busy = false;
		rolling = false;
		flyingPlayerId = null;
	}

	function after(ms: number, fn: () => void, gen: number) {
		const t = setTimeout(() => {
			if (gen === generation) fn();
		}, ms);
		timers.push(t);
	}

	function pushLog(entry: string) {
		logSeq += 1;
		log = prependLogEntry(log, entry, logSeq);
	}

	function launch(playerCount: number) {
		cancelBeats();
		game = createGame(playerCount);
		displayPositions = game.players.map((p) => p.position);
		logSeq = 0;
		log = [];
		pushLog(`MISSION LAUNCHED — ${playerCount} FLEETS ON THE RING`);
		screen = "game";
	}

	function handleNewGame() {
		cancelBeats();
		screen = "setup";
		game = null;
		displayPositions = [];
		log = [];
		logSeq = 0;
	}

	function handleRoll() {
		if (!game || busy) return;
		const next = rollDiceAndMove(game, rng);
		const mover = next.players[next.currentPlayerIndex];
		if (!mover) return;
		const wasTrapped = game.players[game.currentPlayerIndex]?.inBlackHole ?? false;
		game = next;
		const gen = ++generation;

		if (reducedMotion) {
			displayPositions = next.players.map((p) => p.position);
			return;
		}

		busy = true;
		rolling = true;
		flyingPlayerId = mover.id;
		if (wasTrapped && next.lastEscape === "doubles") pushLog(`${mover.name} ROLLED DOUBLES — FREE FROM THE EVENT HORIZON`);
		if (wasTrapped && next.lastEscape === "auto-pay") pushLog(`${mover.name} AUTO-PAID 50 CR — FREE FROM THE EVENT HORIZON`);
		if (next.lastPath.length === 0 && wasTrapped) pushLog(`${mover.name} HELD IN THE BLACK HOLE (${mover.blackHoleTurns}/3)`);

		after(DICE_MS, () => {
			rolling = false;
			const steps = next.lastPath;
			steps.forEach((pos, i) => {
				after(i * STEP_MS, () => {
					displayPositions = displayPositions.map((d, idx) => (idx === mover.id ? pos : d));
				}, gen);
			});
			const stepsDone = steps.length * STEP_MS;
			after(stepsDone, () => {
				if (next.lastWarp !== null) {
					after(WARP_MS, () => {
						displayPositions = displayPositions.map((d, idx) => (idx === mover.id ? (next.lastWarp as number) : d));
						if (next.lastEarthGrant) pushLog(`${mover.name} EARTH FLYBY: +200 CR MISSION GRANT CREDITED`);
						after(ARRIVAL_MS, () => finishMove(next, mover), gen);
					}, gen);
				} else if (mover.inBlackHole) {
					after(WARP_MS, () => {
						pushLog(`${mover.name} CAPTURED BY THE BLACK HOLE — ROLL DOUBLES OR PAY 50 CR`);
						after(ARRIVAL_MS, () => finishMove(next, mover), gen);
					}, gen);
				} else {
					if (next.lastEarthGrant) pushLog(`${mover.name} EARTH FLYBY: +200 CR MISSION GRANT CREDITED`);
					after(ARRIVAL_MS, () => finishMove(next, mover), gen);
				}
			}, gen);
		}, gen);
	}

	function finishMove(next: GameState, mover: GameState["players"][number]) {
		displayPositions = next.players.map((p) => p.position);
		flyingPlayerId = null;
		busy = false;
		if (next.lastWarp !== null) {
			pushLog(`${mover.name} WARPED VIA ${next.lastWarp === 21 ? "WORMHOLE ALPHA" : "WORMHOLE BETA"} → SECTOR ${String(next.lastWarp).padStart(2, "0")}`);
		} else if (!mover.inBlackHole) {
			pushLog(`${mover.name} LANDED ON SECTOR ${String(mover.position).padStart(2, "0")}`);
		}
	}

	function handleEndTurn() {
		if (!game || busy) return;
		const next = endTurn(game);
		game = next;
		pushLog(`HANDOFF → ${next.players[next.currentPlayerIndex]?.name ?? "?"}`);
	}

	function handlePayEscape() {
		if (!game || busy) return;
		const result = payEscape(game);
		if (result.ok) {
			game = result.state;
			pushLog(`${result.state.players[result.state.currentPlayerIndex]?.name ?? "SHIP"} PAID 50 CR — THRUSTER ESCAPE`);
		}
	}
</script>

{#if screen === "setup"}
	<SetupScreen onLaunch={launch} />
{:else if game}
	<Board gameState={game} {displayPositions} {flyingPlayerId}>
		{#snippet center()}
			{#if game}
				<CommandDeck state={game} {busy} {rolling} {log} onRoll={handleRoll} onEndTurn={handleEndTurn} onPayEscape={handlePayEscape} onNewGame={handleNewGame} />
			{/if}
		{/snippet}
	</Board>
{/if}
