<script lang="ts">
	import Board from "$lib/components/board/Board.svelte";
	import { hullFor } from "$lib/components/board/ship-data";
	import CommandDeck from "$lib/components/hud/CommandDeck.svelte";

	interface LogEntry {
		id: number;
		text: string;
		tone: "info" | "grant" | "warp" | "danger" | "escape";
	}
	import SetupScreen from "$lib/components/SetupScreen.svelte";
	import { createGame, endTurn, escapeBlackHole, rollDiceAndMove } from "$lib/engine/game";
	import type { GameEvent, GameState } from "$lib/engine/types";
	import { onDestroy } from "svelte";

	let screen = $state<"setup" | "game">("setup");
	let game = $state<GameState | null>(null);
	let log = $state<LogEntry[]>([]);
	let logId = 0;
	let animating = $state(false);
	let rolling = $state(false);
	let rollId = $state(0);
	let ghost = $state<{ playerIndex: number; position: number } | null>(null);
	let flashIndex = $state<number | null>(null);
	let flashKind = $state<"warp" | "capture" | "arrival" | null>(null);
	let earthPulse = $state(false);
	let reducedMotion = $state(false);

	let diceQueue: [number, number][] = [];
	let choreoGen = 0;
	let timers: ReturnType<typeof setTimeout>[] = [];

	$effect(() => {
		const query = window.matchMedia("(prefers-reduced-motion: reduce)");
		reducedMotion = query.matches;
		const onChange = (event: MediaQueryListEvent) => {
			reducedMotion = event.matches;
		};
		query.addEventListener("change", onChange);
		return () => query.removeEventListener("change", onChange);
	});

	$effect(() => {
		window.__xspace = {
			queueDice(dice) {
				for (const pair of dice) {
					const [a, b] = pair;
					if (
						Number.isInteger(a) &&
						Number.isInteger(b) &&
						a >= 1 &&
						a <= 6 &&
						b >= 1 &&
						b <= 6
					) {
						diceQueue.push([a, b]);
					}
				}
			},
		};
		return () => {
			window.__xspace = undefined;
		};
	});

	function cancelChoreography(): void {
		choreoGen += 1;
		for (const id of timers) clearTimeout(id);
		timers = [];
		animating = false;
		rolling = false;
		ghost = null;
		flashIndex = null;
		flashKind = null;
		earthPulse = false;
	}

	function wait(ms: number, gen: number): Promise<boolean> {
		return new Promise((resolve) => {
			const id = setTimeout(() => resolve(gen === choreoGen), ms);
			timers.push(id);
		});
	}

	function appendLog(text: string, tone: LogEntry["tone"]): void {
		log = [...log, { id: ++logId, text, tone }];
	}

	function logEvents(events: GameEvent[]): void {
		for (const event of events) {
			const callsign = hullFor(event.playerIndex).callsign;
			switch (event.type) {
				case "roll":
					appendLog(`${callsign} rolled ${event.dice[0]} + ${event.dice[1]} = ${event.dice[0] + event.dice[1]}`, "info");
					break;
				case "step":
					break;
				case "earth-payout":
					appendLog(`Earth Flyby: +${event.amount} CR Mission Grant credited to ${callsign}`, "grant");
					break;
				case "warp":
					appendLog(`${callsign} warped via ${event.from === 7 ? "Wormhole Alpha" : "Wormhole Beta"} → Sector ${String(event.to).padStart(2, "0")}`, "warp");
					break;
				case "black-hole-capture":
					appendLog(`${callsign} trapped in the Event Horizon — roll doubles or burn 50 CR thruster fuel`, "danger");
					break;
				case "black-hole-escape":
					appendLog(
						event.method === "doubles"
							? `${callsign} escaped the Event Horizon on doubles`
							: event.method === "paid"
								? `${callsign} burned 50 CR thruster fuel to escape`
								: `${callsign} auto-paid 50 CR fuel and escaped the Event Horizon`,
						"escape",
					);
					break;
				case "black-hole-failed":
					appendLog(`${callsign} failed escape roll — turn ${event.turns} in the Event Horizon`, "danger");
					break;
			}
		}
	}

	async function handleRoll(): Promise<void> {
		if (game === null || game.phase !== "awaiting-roll" || animating) return;
		const startPlayer = game.currentPlayerIndex;
		const startPosition = game.players[startPlayer]?.position ?? 0;
		const forced = diceQueue.shift();
		const next = rollDiceAndMove(game, forced ? { dice: forced } : { rng: Math.random });
		game = next;
		rollId += 1;
		logEvents(next.lastEvents);

		if (reducedMotion) {
			ghost = null;
			animating = false;
			return;
		}

		const gen = ++choreoGen;
		animating = true;
		rolling = true;
		ghost = { playerIndex: startPlayer, position: startPosition };
		if (next.lastEvents.some((e) => e.type === "earth-payout")) earthPulse = true;

		const DICE_MS = 720;
		const ARRIVAL_MS = 220;
		if (!(await wait(DICE_MS, gen))) return;
		rolling = false;

		const steps = next.lastEvents.filter((e): e is Extract<GameEvent, { type: "step" }> => e.type === "step");
		const warp = next.lastEvents.find((e): e is Extract<GameEvent, { type: "warp" }> => e.type === "warp");
		const captured = next.lastEvents.some((e) => e.type === "black-hole-capture");
		const reserve = DICE_MS + ARRIVAL_MS + (warp ? 850 : 0) + (captured ? 800 : 0);
		const stepMs =
			steps.length > 0 ? Math.min(190, Math.max(120, Math.floor((3200 - reserve) / steps.length))) : 0;

		for (const step of steps) {
			ghost = { playerIndex: startPlayer, position: step.to };
			if (!(await wait(stepMs, gen))) return;
		}

		if (warp) {
			flashIndex = warp.from;
			flashKind = "warp";
			if (!(await wait(850, gen))) return;
			ghost = { playerIndex: startPlayer, position: warp.to };
			flashIndex = null;
			flashKind = null;
		}

		if (captured) {
			flashIndex = 14;
			flashKind = "capture";
			if (!(await wait(800, gen))) return;
			flashIndex = null;
			flashKind = null;
		}

		const finalPosition = next.players[startPlayer]?.position ?? startPosition;
		flashIndex = finalPosition;
		flashKind = "arrival";
		if (!(await wait(ARRIVAL_MS, gen))) return;
		flashIndex = null;
		flashKind = null;
		earthPulse = false;
		ghost = null;
		animating = false;
	}

	function handleEndTurn(): void {
		if (game === null || animating) return;
		game = endTurn(game);
	}

	function handlePayFuel(): void {
		if (game === null || animating) return;
		const next = escapeBlackHole(game);
		if (next !== game) {
			game = next;
			logEvents(next.lastEvents);
		}
	}

	function handleLaunch(playerCount: 2 | 3 | 4): void {
		cancelChoreography();
		game = createGame(playerCount);
		log = [];
		appendLog(`${playerCount} commanders deployed to Earth. ${hullFor(0).callsign} opens the mission.`, "info");
		screen = "game";
	}

	function handleNewGame(): void {
		cancelChoreography();
		game = null;
		log = [];
		screen = "setup";
	}

	onDestroy(cancelChoreography);
</script>

{#if screen === "setup"}
	<SetupScreen onLaunch={handleLaunch} />
{:else if game !== null}
	<div class="game-shell">
		<div class="board-wrap">
			<Board
				players={game.players}
				currentPlayerIndex={game.currentPlayerIndex}
				{ghost}
				{flashIndex}
				{flashKind}
				{earthPulse}
			>
				<CommandDeck
					state={game}
					{animating}
					{rolling}
					{rollId}
					{log}
					onRoll={handleRoll}
					onEndTurn={handleEndTurn}
					onPayFuel={handlePayFuel}
					onNewGame={handleNewGame}
				/>
			</Board>
		</div>
	</div>
{/if}

<style>
	.game-shell {
		height: 100dvh;
		display: flex;
		flex-direction: column;
		background:
			radial-gradient(circle at 50% 0%, rgba(75, 225, 255, 0.06), transparent 50%), #060a13;
	}
	.board-wrap {
		flex: 1;
		min-height: 0;
		padding: 8px;
	}
</style>
