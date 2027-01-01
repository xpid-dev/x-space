<script lang="ts">
	import { createGame, endTurn, escapeBlackHoleByPayment, rollDiceAndMove } from '$lib/engine/game.js';
	import { spaceAt } from '$lib/engine/board.js';
	import type { GameState, MoveRecord } from '$lib/engine/types.js';
	import { ARRIVAL_MS, DICE_MS, DICE_SETTLE_MS, STEP_MS, WARP_MS } from '$lib/choreography.js';
	import Board from '$lib/components/board/Board.svelte';
	import CommandDeck from '$lib/components/hud/CommandDeck.svelte';
	import SetupScreen from '$lib/components/SetupScreen.svelte';

	interface XspaceHook {
		getState: () => GameState | null;
		isAnimating: () => boolean;
	}
	function setXspaceHook(hook: XspaceHook): void {
		Object.assign(globalThis, { __xspace: hook });
	}


	function mulberry32(seed: number): () => number {
		let a = seed >>> 0;
		return () => {
			a |= 0;
			a = (a + 0x6d2b79f5) | 0;
			let t = Math.imul(a ^ (a >>> 15), 1 | a);
			t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
			return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
		};
	}

	let game = $state<GameState | null>(null);
	let displayPositions = $state<number[]>([]);
	let animating = $state(false);
	let rolling = $state(false);
	let displayDice = $state<[number, number] | null>(null);
	let log = $state<string[]>([]);
	let rng = $state<() => number>(() => Math.random());
	let timers: ReturnType<typeof setTimeout>[] = [];
	let generation = 0;

	function initialSeed(): number | null {
		const raw = new URLSearchParams(window.location.search).get('seed');
		if (raw === null) return null;
		const parsed = Number.parseInt(raw, 10);
		return Number.isNaN(parsed) ? null : parsed;
	}
	const seed = initialSeed();

	function clearTimers() {
		for (const t of timers) clearTimeout(t);
		timers = [];
	}
	function after(ms: number, fn: () => void) {
		const gen = generation;
		timers.push(setTimeout(() => {
			if (gen === generation) fn();
		}, ms));
	}
	function finish() {
		animating = false;
		rolling = false;
		if (game) displayPositions = game.players.map((p) => p.position);
	}
	function reducedMotion(): boolean {
		return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	}

	function logFor(move: MoveRecord): string {
		const player = game?.players[move.playerIndex];
		const name = player?.name ?? 'Ship';
		if (move.escaped === 'paid' && move.dice === null) return `${name} burned 50 CR thruster fuel — freed in place at the Black Hole.`;
		if (move.escaped === 'paid') return `${name} auto-paid 50 CR thruster fuel — freed in place at the Black Hole.`;
		if (move.escaped === 'doubles') return `${name} rolled doubles — free from the Event Horizon.`;
		if (move.trapped) return move.path.length === 0
			? `${name} held in the Event Horizon (attempt ${player?.blackHoleTurns ?? 1}/3). Roll doubles or burn 50 CR.`
			: `${name} captured by the Black Hole — Event Horizon lock.`;
		if (move.warp) return `${name} warped via ${spaceAt(move.warp.from).name} → Sector ${String(move.warp.to).padStart(2, '0')}.`;
		if (move.passedEarth) return `Earth Flyby: +200 CR Mission Grant credited to ${name}.`;
		return `${name} advanced to Sector ${String(move.path.at(-1) ?? move.from).padStart(2, '0')} — ${spaceAt(move.path.at(-1) ?? move.from).name}.`;
	}

	function startGame(count: 2 | 3 | 4) {
		clearTimers();
		generation++;
		rng = seed !== null ? mulberry32(seed) : () => Math.random();
		game = createGame(count);
		displayPositions = game.players.map(() => 0);
		displayDice = null;
		log = ['Mission launched. All fleets at Earth. Vanguard has the conn.'];
	}

	function handleRoll() {
		if (!game || animating) return;
		let next: GameState;
		try {
			next = rollDiceAndMove(game, { rng });
		} catch {
			return;
		}
		const move = next.lastMove;
		game = next;
		displayDice = next.lastRoll;
		if (move) log = [...log.slice(-5), logFor(move)];
		if (reducedMotion()) {
			displayPositions = next.players.map((p) => p.position);
			return;
		}
		const idx = next.currentPlayerIndex;
		animating = true;
		rolling = true;
		const path = move?.path ?? [];
		const hasWarp = move?.warp !== null && move?.warp !== undefined;
		const steps = hasWarp ? path.slice(0, -1) : path;
		// Tumble ends first; the dice then settle onto their faces for the
		// hold, and only then does the ship start stepping.
		after(DICE_MS, () => {
			rolling = false;
		});
		after(DICE_MS + DICE_SETTLE_MS, () => {
			if (steps.length === 0) {
				after(ARRIVAL_MS, finish);
				return;
			}
			steps.forEach((pos, i) => {
				after((i + 1) * STEP_MS, () => {
					displayPositions = displayPositions.map((p, j) => (j === idx ? pos : p));
				});
			});
			const afterSteps = steps.length * STEP_MS;
			if (hasWarp) {
				after(afterSteps + WARP_MS, () => {
					const dest = path.at(-1);
					if (dest !== undefined) displayPositions = displayPositions.map((p, j) => (j === idx ? dest : p));
				});
				after(afterSteps + WARP_MS + ARRIVAL_MS, finish);
			} else {
				after(afterSteps + ARRIVAL_MS, finish);
			}
		});
	}

	function handleEndTurn() {
		if (!game || animating) return;
		game = endTurn(game);
	}
	function handlePayEscape() {
		if (!game || animating) return;
		const next = escapeBlackHoleByPayment(game);
		if (!next) return;
		game = next;
		if (next.lastMove) log = [...log.slice(-5), logFor(next.lastMove)];
	}
	function handleNewGame() {
		clearTimers();
		generation++;
		animating = false;
		rolling = false;
		game = null;
		displayPositions = [];
	}

	$effect(() => {
		setXspaceHook({ getState: () => game, isAnimating: () => animating });
		return () => clearTimers();
	});
</script>

{#if !game}
	<SetupScreen onLaunch={startGame} />
{:else}
	{@const g = game}
	<div class="h-dvh w-full overflow-hidden bg-[var(--background)]">
		<Board game={g} {displayPositions}>
			{#snippet center()}
				<CommandDeck
					game={g}
					{displayDice}
					{rolling}
					{animating}
					{log}
					onRoll={handleRoll}
					onEndTurn={handleEndTurn}
					onPayEscape={handlePayEscape}
					onNewGame={handleNewGame}
				/>
			{/snippet}
		</Board>
	</div>
{/if}
