<script lang="ts">
	import BoardGrid from "$lib/components/board/BoardGrid.svelte";
	import SetupScreen from "$lib/components/SetupScreen.svelte";
	import CommandDeck from "$lib/components/hud/CommandDeck.svelte";
	import { createGame, endTurn, rollDiceAndMove } from "$lib/engine/game.js";
	import type { GameState } from "$lib/engine/types.js";

	const DICE_TUMBLE_MS = 750;
	const DICE_SETTLE_MS = 180;
	const WARP_MS = 750;
	const CAPTURE_MS = 750;
	const ARRIVAL_MS = 220;
	const TOTAL_BUDGET_MS = 3200;

	let screen = $state<"setup" | "game">("setup");
	let game = $state<GameState | null>(null);
	let displayPositions = $state<number[]>([]);
	let dice = $state<[number, number] | null>(null);
	let rolling = $state(false);
	let busy = $state(false);
	let hoppingPlayerId = $state<number | null>(null);
	let warpingPlayerId = $state<number | null>(null);
	let capturedPlayerId = $state<number | null>(null);
	let earthFlash = $state(false);
	let log = $state<string[]>([]);
	let reducedMotion = $state(false);
	let generation = 0;

	$effect(() => {
		const query = window.matchMedia("(prefers-reduced-motion: reduce)");
		const update = () => {
			reducedMotion = query.matches;
		};
		update();
		query.addEventListener("change", update);
		return () => {
			query.removeEventListener("change", update);
			generation += 1; // Cancel any in-flight choreography on unmount.
		};
	});

	function wait(ms: number): Promise<void> {
		return new Promise((resolve) => setTimeout(resolve, ms));
	}

	function nextDie(): number {
		const bytes = new Uint32Array(1);
		for (;;) {
			globalThis.crypto.getRandomValues(bytes);
			const value = bytes[0];
			if (value === undefined) continue;
			// Rejection sampling: 2^32 is not a multiple of 6, so reject the tail.
			if (value >= 4294967292) continue;
			return (value % 6) + 1;
		}
	}

	function nextDice(): [number, number] {
		const queue = window.__xspaceTestDice;
		if (queue !== undefined && queue.length > 0) {
			const pair = queue.shift();
			if (pair !== undefined && pair.length === 2) {
				const [first, second] = pair;
				if (
					first !== undefined &&
					second !== undefined &&
					first >= 1 &&
					first <= 6 &&
					second >= 1 &&
					second <= 6
				) {
					return [first, second];
				}
			}
		}
		return [nextDie(), nextDie()];
	}

	/** Hop duration scaled so a 12-step roll still fits the 3.2s turn budget. */
	function hopDuration(steps: number, special: boolean): number {
		if (steps <= 0) return 0;
		const budget =
			TOTAL_BUDGET_MS - DICE_TUMBLE_MS - DICE_SETTLE_MS - (special ? WARP_MS : 0) - ARRIVAL_MS;
		return Math.min(200, Math.max(165, Math.floor(budget / steps)));
	}

	function addLog(entry: string): void {
		log = [entry, ...log].slice(0, 6);
	}

	function launch(playerCount: number): void {
		generation += 1;
		const state = createGame(playerCount);
		game = state;
		displayPositions = state.players.map(() => 0);
		dice = null;
		busy = false;
		rolling = false;
		hoppingPlayerId = null;
		warpingPlayerId = null;
		capturedPlayerId = null;
		earthFlash = false;
		log = [`Mission launched — ${playerCount} commanders. Player 1, you have the helm.`];
		screen = "game";
	}

	function newGame(): void {
		generation += 1;
		screen = "setup";
		game = null;
		displayPositions = [];
		dice = null;
		busy = false;
		rolling = false;
		hoppingPlayerId = null;
		warpingPlayerId = null;
		capturedPlayerId = null;
		earthFlash = false;
		log = [];
	}

	async function doRoll(payEscape: boolean): Promise<void> {
		if (!game || busy) return;
		const gen = generation;
		const player = game.players[game.currentPlayerIndex];
		if (!player) return;
		const playerId = player.id;
		busy = true;
		rolling = true;
		const roll = nextDice();
		dice = roll;

		if (!reducedMotion) await wait(DICE_TUMBLE_MS);
		if (gen !== generation) return;
		rolling = false;
		if (!reducedMotion) await wait(DICE_SETTLE_MS);
		if (gen !== generation) return;

		const result = rollDiceAndMove(game, { dice: roll, payEscape });
		game = result.state;
		const settled = result.state.players[playerId]?.position ?? player.position;

		if (result.escaped) {
			addLog(`${player.name} escaped the Event Horizon and flew ${roll[0] + roll[1]} sectors.`);
		} else if (result.trapped && result.path.length > 0) {
			addLog(`${player.name} was captured by the Black Hole at Sector 14.`);
		} else if (result.trapped) {
			addLog(`${player.name} remains trapped — ${roll[0] + roll[1]} is not doubles.`);
		} else if (result.warped) {
			addLog(
				`${player.name} warped via Sector ${result.warped.from} → Sector ${result.warped.to}.`,
			);
		} else {
			addLog(`${player.name} rolled ${roll[0]} + ${roll[1]} → Sector ${settled}.`);
		}
		if (result.earthBonus > 0) {
			addLog(`Earth Flyby: +200 CR Mission Grant credited to ${player.name}.`);
			earthFlash = true;
			setTimeout(() => {
				if (generation === gen) earthFlash = false;
			}, 700);
		}

		if (reducedMotion) {
			displayPositions = result.state.players.map((p) => p.position);
			busy = false;
			return;
		}

		const special = result.warped !== null || (result.trapped && result.path.length > 0);
		const hop = hopDuration(result.path.length, special);
		for (const pos of result.path) {
			if (gen !== generation) return;
			displayPositions = displayPositions.map((p, i) => (i === playerId ? pos : p));
			hoppingPlayerId = playerId;
			await wait(hop);
			if (gen !== generation) return;
			hoppingPlayerId = null;
		}
		if (result.warped) {
			const warpTarget = result.warped.to;
			displayPositions = displayPositions.map((p, i) => (i === playerId ? warpTarget : p));
			warpingPlayerId = playerId;
			await wait(WARP_MS);
			if (gen !== generation) return;
			warpingPlayerId = null;
		}
		if (result.trapped && result.path.length > 0) {
			capturedPlayerId = playerId;
			await wait(CAPTURE_MS);
			if (gen !== generation) return;
			capturedPlayerId = null;
		}
		if (!special) await wait(ARRIVAL_MS);
		if (gen !== generation) return;
		displayPositions = result.state.players.map((p) => p.position);
		busy = false;
	}

	function handleEndTurn(): void {
		if (!game || busy) return;
		const next = endTurn(game);
		const player = next.players[next.currentPlayerIndex];
		game = next;
		if (player) addLog(`${player.name} takes the helm.`);
	}
</script>

{#if screen === "setup"}
	<SetupScreen onLaunch={launch} />
{:else if game}
	{@const state = game}
	<div class="game-shell">
		<header class="game-head">
			<h1 class="font-mono">SPACE MONOPOLY</h1>
			<span class="font-mono game-head-meta">28 SECTORS · ROUND {state.round}</span>
		</header>
		<div class="board-wrap">
			<BoardGrid
				game={state}
				{displayPositions}
				{hoppingPlayerId}
				{warpingPlayerId}
				{capturedPlayerId}
			>
				{#snippet center()}
					<CommandDeck
						game={state}
						{dice}
						{rolling}
						busy={busy || rolling}
						{log}
						{earthFlash}
						onRoll={() => void doRoll(false)}
						onPayEscapeRoll={() => void doRoll(true)}
						onEndTurn={handleEndTurn}
						onNewGame={newGame}
					/>
				{/snippet}
			</BoardGrid>
		</div>
	</div>
{/if}

<style>
	.game-shell {
		height: 100dvh;
		display: flex;
		flex-direction: column;
		background: #060a13;
	}
	.game-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 6px 12px;
		border-bottom: 1px solid var(--border);
		flex: none;
	}
	.game-head h1 {
		font-size: 13px;
		letter-spacing: 0.18em;
		color: var(--signal-ion);
	}
	.game-head-meta {
		font-size: 11px;
		letter-spacing: 0.12em;
		color: var(--micro-foreground);
	}
	.board-wrap {
		flex: 1;
		min-height: 0;
		padding: 8px;
	}
</style>
