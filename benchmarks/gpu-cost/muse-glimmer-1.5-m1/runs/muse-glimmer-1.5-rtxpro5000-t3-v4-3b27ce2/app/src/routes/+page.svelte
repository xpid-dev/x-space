<script lang="ts">
	import Board from "$lib/components/board/Board.svelte";
	import CommandDeck from "$lib/components/hud/CommandDeck.svelte";
	import SetupScreen from "$lib/components/SetupScreen.svelte";
	import { PLAYER_COLORS } from "$lib/player-colors";
	import { BOARD } from "$lib/engine/board";
	import { ARRIVAL_MS, DICE_MS, flightDurations } from "$lib/choreography";
	import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "$lib/engine/game";
	import type { GameEvent, GameState, RollOutcome } from "$lib/engine/types";

	let screen = $state<"setup" | "game">("setup");
	let game = $state<GameState | null>(null);
	let displayPositions = $state<Record<number, number>>({ 0: 0, 1: 0, 2: 0, 3: 0 });
	let busy = $state(false);
	let dice = $state<[number, number]>([3, 5]);
	let diceRolling = $state(false);
	let log = $state<string[]>([]);

	let diceQueue: [number, number][] = [];
	let settledWaiters: (() => void)[] = [];
	let generation = 0;

	const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

	function wait(ms: number): Promise<void> {
		if (reducedMotion()) return Promise.resolve();
		return new Promise((resolve) => setTimeout(resolve, ms));
	}

	function resolveSettled() {
		const waiters = settledWaiters;
		settledWaiters = [];
		for (const w of waiters) w();
	}

	function launch(playerCount: 2 | 3 | 4) {
		generation += 1;
		game = createGame(playerCount);
		displayPositions = { 0: 0, 1: 0, 2: 0, 3: 0 };
		dice = [3, 5];
		diceRolling = false;
		busy = false;
		log = ["Mission launched. All ships on Earth. Player 1 to roll."];
		screen = "game";
		resolveSettled();
	}

	function toSetup() {
		generation += 1;
		busy = false;
		diceRolling = false;
		game = null;
		screen = "setup";
		resolveSettled();
	}

	function describe(events: GameEvent[], playerName: string): string[] {
		const lines: string[] = [];
		for (const e of events) {
			if (e.type === "passed-earth") lines.push(`${playerName}: Earth Flyby — +200 CR Mission Grant credited`);
			else if (e.type === "warped") lines.push(`${playerName} warped via Wormhole ${e.from === 7 ? "Alpha" : "Beta"} → Sector ${e.to}`);
			else if (e.type === "trapped") lines.push(`${playerName}: Event Horizon lock — roll doubles or burn 50 CR thruster fuel`);
			else if (e.type === "escaped") lines.push(`${playerName} escaped the Black Hole (${e.via === "doubles" ? "doubles" : "50 CR fuel"})`);
			else if (e.type === "escape-rejected") lines.push(`${playerName} failed escape roll — still trapped`);
		}
		return lines;
	}

	async function choreograph(outcome: RollOutcome, playerId: number, startPos: number) {
		const gen = generation;
		const reduced = reducedMotion();
		const warp = outcome.events.find((e) => e.type === "warped");
		if (reduced) {
			displayPositions[playerId] = outcome.state.players[playerId]?.position ?? startPos;
			diceRolling = false;
			busy = false;
			resolveSettled();
			return;
		}
		diceRolling = true;
		await wait(DICE_MS); // 700ms tumble + 200ms settle hold
		if (gen !== generation) return;
		diceRolling = false;
		// Durations are drawn from one shared 3.2s budget: the warp hop is
		// weighted inside it, never added on top of the dice-step budget.
		const durations = flightDurations(outcome.path, warp ? { from: warp.from, to: warp.to } : undefined);
		for (const [i, step] of outcome.path.entries()) {
			displayPositions[playerId] = step;
			await wait(durations[i] ?? 0);
			if (gen !== generation) return;
		}
		await wait(ARRIVAL_MS); // arrival beat
		if (gen !== generation) return;
		busy = false;
		resolveSettled();
	}

	function onRoll() {
		if (!game || busy || game.hasRolled) return;
		const player = game.players[game.currentPlayerIndex] as (typeof game.players)[number];
		const startPos = player.position;
		const queued = diceQueue.shift();
		const rolled: [number, number] = queued ?? [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];
		const outcome = rollDiceAndMove(game, { dice: rolled });
		game = outcome.state;
		dice = outcome.roll;
		log = [...describe(outcome.events, player.name), ...log].slice(0, 12);
		busy = true;
		void choreograph(outcome, player.id, startPos);
	}

	function onEndTurn() {
		if (!game || busy || !game.hasRolled) return;
		game = endTurn(game);
		const next = game.players[game.currentPlayerIndex] as (typeof game.players)[number];
		log = [`${next.name} to roll.`, ...log].slice(0, 12);
	}

	function onPayEscape() {
		if (!game || busy || game.hasRolled) return;
		const active = game.players[game.currentPlayerIndex] as (typeof game.players)[number];
		if (!active.inBlackHole) return;
		game = payBlackHoleEscape(game);
		log = [`${active.name} burned 50 CR thruster fuel to escape the Black Hole.`, ...log].slice(0, 12);
	}

	$effect(() => {
		window.__xspace = {
			queueDice: (d) => diceQueue.push(d),
			getSettledState: () => {
				if (!busy && !diceRolling) return Promise.resolve(game);
				return new Promise<GameState | null>((resolve) => {
					settledWaiters.push(() => resolve(game));
				});
			},
		};
	});
</script>

{#if screen === "setup" || !game}
	<SetupScreen onLaunch={launch} />
{:else}
	<main class="flex h-dvh flex-col overflow-hidden p-2 sm:p-3" aria-label="Tactical star chart">
		<div class="min-h-0 flex-1">
			<Board spaces={BOARD} {game} {displayPositions} colors={PLAYER_COLORS}>
				<CommandDeck
					{game}
					colors={PLAYER_COLORS}
					{dice}
					rolling={diceRolling}
					{busy}
					{log}
					onRoll={onRoll}
					onEndTurn={onEndTurn}
					onPayEscape={onPayEscape}
					onNewGame={toSetup}
				/>
			</Board>
		</div>
	</main>
{/if}
