<script lang="ts">
	import Board from "$lib/components/board/Board.svelte";
	import CommandDeck from "$lib/components/hud/CommandDeck.svelte";
	import SetupScreen from "$lib/components/SetupScreen.svelte";
	import {
		ARRIVAL_MS,
		CAPTURE_FX_MS,
		DICE_SETTLE_MS,
		DICE_TUMBLE_MS,
		WARP_FX_MS,
		isReducedMotion,
		parseDiceQueue,
		stepDurationMs,
	} from "$lib/choreography";
	import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "$lib/engine/game";
	import type { GameState, LastMove } from "$lib/engine/types";

	type Screen = "setup" | "board";
	type Fx = { tile: number; kind: "warp" | "capture" | "earth" } | null;

	let screen = $state<Screen>("setup");
	let game = $state<GameState | null>(null);
	let busy = $state(false);
	let rolledThisTurn = $state(false);
	let diceValues = $state<[number, number] | null>(null);
	let rolling = $state(false);
	let settled = $state(true);
	let displayPositions = $state<Record<number, number>>({});
	let fx = $state<Fx>(null);
	let docked = $state(false);
	let reduced = $state(false);
	let diceQueue = $state<[number, number][]>([]);

	let epoch = 0;
	let timers: ReturnType<typeof setTimeout>[] = [];

	function after(ms: number, fn: () => void) {
		const myEpoch = epoch;
		timers.push(
			setTimeout(() => {
				if (myEpoch === epoch) fn();
			}, ms),
		);
	}

	function clearTimers() {
		for (const t of timers) clearTimeout(t);
		timers = [];
	}

	$effect(() => {
		if (typeof window === "undefined") return;
		reduced = isReducedMotion(window.location.search);
		diceQueue = parseDiceQueue(window.location.search);
		const mq = window.matchMedia("(max-width: 640px) or (orientation: portrait)");
		const sync = () => (docked = mq.matches);
		sync();
		mq.addEventListener("change", sync);
		return () => mq.removeEventListener("change", sync);
	});

	function handleLaunch(count: 2 | 3 | 4) {
		epoch++;
		clearTimers();
		game = createGame(count);
		screen = "board";
		busy = false;
		rolledThisTurn = false;
		diceValues = null;
		rolling = false;
		settled = true;
		displayPositions = {};
		fx = null;
	}

	function handleNewGame() {
		epoch++;
		clearTimers();
		screen = "setup";
		game = null;
		busy = false;
		rolledThisTurn = false;
		diceValues = null;
		rolling = false;
		settled = true;
		displayPositions = {};
		fx = null;
	}

	function doEndTurn() {
		if (!game) return;
		game = endTurn(game);
		rolledThisTurn = false;
		diceValues = null;
	}

	function finishMove(move: LastMove) {
		displayPositions = {};
		settled = true;
		busy = false;
		fx = null;
		rolledThisTurn = true;
		// A trapped player who stays burns the turn.
		if (move.to === move.from && move.trapped && !move.escaped) doEndTurn();
	}

	function handleRoll() {
		if (!game || busy || rolledThisTurn) return;
		const dice = diceQueue.length > 0 ? diceQueue.shift() : undefined;
		let next: GameState;
		try {
			next = rollDiceAndMove(game, dice, () => Math.random());
		} catch {
			return;
		}
		const move = next.lastMove;
		if (!move) return;
		game = next;

		if (reduced) {
			diceValues = next.lastRoll;
			finishMove(move);
			return;
		}

		busy = true;
		settled = false;
		rolling = true;
		diceValues = null;
		fx = null;
		displayPositions = { [move.playerId]: move.from };

		after(DICE_TUMBLE_MS, () => {
			rolling = false;
			diceValues = next.lastRoll;
			if (move.passedEarth && move.to !== move.from) fx = { tile: 0, kind: "earth" };
			after(DICE_SETTLE_MS, () => {
				const hasSpecialFx =
					move.warpedTo !== null || (move.trapped && move.to !== move.from);
				const stepMs = stepDurationMs(move.path.length, hasSpecialFx);
				let stepIndex = 0;
				const step = () => {
					const pos = move.path[stepIndex];
					if (pos === undefined) {
						finishFlight();
						return;
					}
					displayPositions = { ...displayPositions, [move.playerId]: pos };
					stepIndex++;
					after(stepMs, step);
				};
				const finishFlight = () => {
					const rawLanding = move.path[move.path.length - 1];
					if (move.warpedTo !== null && rawLanding !== undefined) {
						// FX overlays the arrival beat: jump now, settle after the
						// longer of the two — never wait for both in sequence.
						fx = { tile: rawLanding, kind: "warp" };
						displayPositions = { ...displayPositions, [move.playerId]: move.warpedTo };
						after(Math.max(WARP_FX_MS, ARRIVAL_MS), () => {
							fx = null;
							finishMove(move);
						});
					} else if (move.trapped && move.to !== move.from) {
						fx = { tile: move.to, kind: "capture" };
						after(Math.max(CAPTURE_FX_MS, ARRIVAL_MS), () => {
							fx = null;
							finishMove(move);
						});
					} else {
						after(ARRIVAL_MS, () => finishMove(move));
					}
				};
				step();
			});
		});
	}

	function handlePay() {
		if (!game || busy) return;
		const next = payBlackHoleEscape(game);
		if (next !== game) game = next;
	}

	const activePlayerId = $derived(game?.players[game.currentPlayerIndex]?.id ?? 0);
</script>

{#if screen === "setup"}
	<SetupScreen onLaunch={handleLaunch} />
{:else if game}
	{@const current = game}
	<div class="shell" class:docked>
		{#if !docked}
			<Board players={current.players} positions={displayPositions} {activePlayerId} {fx} {settled}>
				{#snippet hud()}
					<CommandDeck
						{...{ state: current, busy, rolledThisTurn, diceValues, rolling }}
						onRoll={handleRoll}
						onEndTurn={doEndTurn}
						onPay={handlePay}
						onNewGame={handleNewGame}
					/>
				{/snippet}
			</Board>
		{:else}
			<div class="board-wrap">
				<Board players={current.players} positions={displayPositions} {activePlayerId} {fx} {settled}>
					{#snippet hud()}<span class="sr-only">Command deck docked below board</span>{/snippet}
				</Board>
			</div>
			<CommandDeck
				{...{ state: current, busy, rolledThisTurn, diceValues, rolling }}
				onRoll={handleRoll}
				onEndTurn={doEndTurn}
				onPay={handlePay}
				onNewGame={handleNewGame}
			/>
		{/if}
	</div>
{/if}

<style>
	.shell {
		height: 100dvh;
		padding: 8px;
		box-sizing: border-box;
	}
	.shell.docked {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 4px;
	}
	.board-wrap {
		flex: none;
		height: 62dvh;
		min-height: 340px;
	}
	@media (max-width: 640px) {
		/* 61dvh: uniform ~61px tiles keep 9.5px names + prices legible
			 while leaving the docked deck enough room for standings + dice
			 tray without internal scroll. */
		.board-wrap {
			height: 61dvh;
			min-height: 370px;
		}
	}
	.shell.docked :global(.command-deck) {
		flex: 1;
		min-height: 0;
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0, 0, 0, 0);
	}
</style>
