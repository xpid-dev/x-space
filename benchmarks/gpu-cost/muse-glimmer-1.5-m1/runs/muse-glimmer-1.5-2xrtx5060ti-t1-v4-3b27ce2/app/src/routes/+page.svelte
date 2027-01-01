<script lang="ts">
	import Board from "$lib/components/board/Board.svelte";
	import { planChoreography } from "$lib/components/board/choreography";
	import CommandDeck from "$lib/components/hud/CommandDeck.svelte";
	import SetupScreen from "$lib/components/setup/SetupScreen.svelte";
	import { createGame, endTurn, escapeBlackHoleByPayment, rollDiceAndMove } from "$lib/engine/game";
	import type { GameState, LastMove, Player } from "$lib/engine/types";
	import { onDestroy } from "svelte";

	type Screen = "setup" | "board";

	let screen = $state<Screen>("setup");
	let game = $state<GameState | null>(null);
	let log = $state<string[]>([]);
	let busy = $state(false);
	let diceDisplay = $state<readonly [number, number] | null>(null);
	let diceRolling = $state(false);
	let visualPositions = $state<Record<string, number>>({});
	let flyingPlayerId = $state<string | null>(null);
	let warpFlashIndex = $state<number | null>(null);
	let captureFlashIndex = $state<number | null>(null);
	let arrivalIndex = $state<number | null>(null);
	let reducedMotion = $state(false);
	let pendingDice: readonly [number, number] | null = null;
	let generation = 0;
	let timers: ReturnType<typeof setTimeout>[] = [];

	function clearTimers() {
		for (const timer of timers) clearTimeout(timer);
		timers = [];
	}

	function after(ms: number, fn: () => void, gen: number) {
		if (ms <= 0) {
			if (gen === generation) fn();
			return;
		}
		const timer = setTimeout(() => {
			if (gen === generation) fn();
		}, ms);
		timers.push(timer);
	}

	function callsignOf(state: GameState, playerId: string): string {
		return state.players.find((p) => p.id === playerId)?.callsign ?? playerId;
	}

	function describeMove(state: GameState, move: LastMove): string {
		const name = callsignOf(state, move.playerId);
		const diceText = move.dice ? `${move.dice[0]} + ${move.dice[1]} = ${move.dice[0] + move.dice[1]}` : "";
		switch (move.outcome) {
			case "captured":
				return `${name} rolled ${diceText} → Sector 14 · Event Horizon lock — roll doubles or burn 50 CR thruster fuel`;
			case "trapped-stay":
				return `${name} rolled ${diceText} · still in Event Horizon (attempt ${state.players.find((p) => p.id === move.playerId)?.blackHoleTurns ?? 0} of 3)`;
			case "escaped-doubles":
				return `${name} rolled doubles (${diceText}) · escaped the Black Hole → Sector ${move.to}`;
			case "escaped-auto-pay":
				return `${name} burned 50 CR thruster fuel · escaped the Black Hole → Sector ${move.to}`;
			case "escaped-manual":
				return `${name} burned 50 CR thruster fuel · escaped the Black Hole`;
			case "moved": {
				let text = `${name} rolled ${diceText} → Sector ${move.to}`;
				if (move.passedEarth) text += " · Earth Flyby: +200 CR Mission Grant credited";
				if (move.warpedFrom === 7) text += " · warped via Wormhole Alpha → Sector 21";
				if (move.warpedFrom === 21) text += " · warped via Wormhole Beta → Sector 7 (+200 CR)";
				return text;
			}
		}
	}

	function settledVisuals(state: GameState): Record<string, number> {
		const visuals: Record<string, number> = {};
		for (const p of state.players) visuals[p.id] = p.position;
		return visuals;
	}

	function handleLaunch(playerCount: number) {
		generation += 1;
		clearTimers();
		game = createGame(playerCount);
		visualPositions = settledVisuals(game);
		diceDisplay = null;
		diceRolling = false;
		busy = false;
		flyingPlayerId = null;
		log = [`Mission launched — ${playerCount} commanders. ${game.players[0]?.callsign ?? ""} opens the flight plan.`];
		screen = "board";
	}

	function handleRoll() {
		if (!game || busy || game.hasRolled) return;
		const dice: readonly [number, number] = pendingDice ?? [
			1 + Math.floor(Math.random() * 6),
			1 + Math.floor(Math.random() * 6),
		];
		pendingDice = null;
		const next = rollDiceAndMove(game, dice);
		game = next;
		const move = next.lastMove;
		if (!move) return;
		if (move.dice) log = [...log, describeMove(next, move)];
		const playerId = move.playerId;
		busy = true;
		diceDisplay = dice;
		diceRolling = true;
		const gen = generation;
		const plan = planChoreography(move, reducedMotion);
		if (reducedMotion) {
			visualPositions = settledVisuals(next);
			diceRolling = false;
			busy = false;
			return;
		}
		after(plan.diceMs, () => {
			diceRolling = false;
			if (plan.steps === 0) {
				after(plan.arrivalMs, () => {
					busy = false;
				}, gen);
				return;
			}
			flyingPlayerId = playerId;
			for (let step = 1; step <= plan.steps; step += 1) {
				after(step * plan.perTileMs, () => {
					visualPositions = { ...visualPositions, [playerId]: (move.from + step) % 28 };
				}, gen);
			}
			// Already inside the diceMs callback, so delays here are relative
			// to the end of the dice tumble — diceMs is counted exactly once.
			after(plan.steps * plan.perTileMs, () => {
				flyingPlayerId = null;
				if (move.warpedFrom !== null) {
					warpFlashIndex = move.warpedFrom;
					after(plan.warpMs, () => {
						visualPositions = { ...visualPositions, [playerId]: move.to };
						warpFlashIndex = null;
					}, gen);
				} else if (move.outcome === "captured") {
					captureFlashIndex = move.to;
					after(plan.captureMs, () => {
						captureFlashIndex = null;
					}, gen);
				}
				arrivalIndex = move.to;
				after(
					plan.arrivalMs + (move.warpedFrom !== null ? plan.warpMs : move.outcome === "captured" ? plan.captureMs : 0),
					() => {
						arrivalIndex = null;
						busy = false;
						visualPositions = settledVisuals(next);
					},
					gen,
				);
			}, gen);
		}, gen);
	}

	function handleEndTurn() {
		if (!game || busy || !game.hasRolled) return;
		const next = endTurn(game);
		game = next;
		visualPositions = settledVisuals(next);
		const nextPlayer: Player | undefined = next.players[next.currentPlayerIndex];
		if (nextPlayer) log = [...log, `${nextPlayer.callsign} takes the helm.`];
	}

	function handlePayEscape() {
		if (!game || busy) return;
		const next = escapeBlackHoleByPayment(game);
		game = next;
		if (next.lastMove) log = [...log, describeMove(next, next.lastMove)];
	}

	function handleNewGame() {
		generation += 1;
		clearTimers();
		game = null;
		log = [];
		busy = false;
		diceDisplay = null;
		diceRolling = false;
		visualPositions = {};
		flyingPlayerId = null;
		warpFlashIndex = null;
		captureFlashIndex = null;
		arrivalIndex = null;
		screen = "setup";
	}

	$effect(() => {
		const media = window.matchMedia("(prefers-reduced-motion: reduce)");
		const update = () => {
			reducedMotion = media.matches;
		};
		update();
		media.addEventListener("change", update);
		return () => media.removeEventListener("change", update);
	});

	$effect(() => {
		if (!new URLSearchParams(window.location.search).has("e2e")) return;
		window.__xspaceTest = {
			setNextDice(dice: readonly [number, number]) {
				pendingDice = dice;
			},
			getState() {
				return game === null ? null : JSON.parse(JSON.stringify(game)) as GameState;
			},
		};
		return () => {
			delete window.__xspaceTest;
		};
	});

	onDestroy(() => clearTimers());
</script>

{#if screen === "setup"}
	<SetupScreen onLaunch={handleLaunch} />
{:else if game}
	<div class="flex h-[100dvh] flex-col bg-background">
		<header class="flex shrink-0 items-center justify-between gap-3 px-3 py-2 sm:px-4">
			<p class="font-mono text-[11px] uppercase tracking-[0.3em] text-signal-ion">
				Space Monopoly <span class="text-micro-foreground">· Star Chart</span>
			</p>
			<p class="hidden font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground sm:block">
				{game.players.length} commanders · 28 sectors
			</p>
		</header>
		{#snippet deck()}
			{#if game}
				<CommandDeck
					game={game}
					dice={diceDisplay}
					{diceRolling}
					{busy}
					{log}
					onRoll={handleRoll}
					onEndTurn={handleEndTurn}
					onPayEscape={handlePayEscape}
					onNewGame={handleNewGame}
				/>
			{/if}
		{/snippet}
		<Board
			{game}
			{visualPositions}
			{flyingPlayerId}
			{warpFlashIndex}
			{captureFlashIndex}
			{arrivalIndex}
			hud={deck}
		/>
	</div>
{/if}
