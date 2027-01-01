<script lang="ts">
	import Board from "$lib/components/board/Board.svelte";
	import CommandDeck from "$lib/components/hud/CommandDeck.svelte";
	import SetupScreen from "$lib/components/setup/SetupScreen.svelte";
	import { parseDiceQueue, planFlight } from "$lib/choreography.js";
	import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove, type PlayerCount } from "$lib/engine/game.js";
	import type { GameState } from "$lib/engine/types.js";
	import { onMount } from "svelte";

	let screen: "setup" | "board" = $state("setup");
	let playerCount: number = $state(2);
	let game: GameState | null = $state(null);
	let rolled = $state(false);
	let animating = $state(false);
	let diceAnimating = $state(false);
	let diceValues: readonly [number, number] | null = $state(null);
	let visualPositions: Record<number, number> = $state({});
	let hoppingPlayerId: number | null = $state(null);
	let tileEffects: Record<number, "warp" | "black-hole" | "earth"> = $state({});
	let log: string[] = $state([]);
	let reducedMotion = $state(false);
	let diceQueue: Array<readonly [number, number]> = [];
	let queueIndex = 0;
	let generation = 0;

	function sleep(ms: number): Promise<void> {
		return new Promise((resolve) => setTimeout(resolve, ms));
	}

	function settledPositions(state: GameState): Record<number, number> {
		const positions: Record<number, number> = {};
		for (const p of state.players) positions[p.id] = p.position;
		return positions;
	}

	function launch() {
		generation++;
		const state = createGame(playerCount as PlayerCount);
		game = state;
		visualPositions = settledPositions(state);
		screen = "board";
		rolled = false;
		animating = false;
		diceAnimating = false;
		diceValues = null;
		tileEffects = {};
		log = [`Mission launched — ${state.players.length} commanders on the ring.`];
	}

	function newGame() {
		generation++;
		screen = "setup";
		game = null;
		rolled = false;
		animating = false;
		diceAnimating = false;
		diceValues = null;
		hoppingPlayerId = null;
		tileEffects = {};
		log = [];
	}

	function describeMove(state: GameState): string[] {
		const move = state.lastMove;
		const player = state.players.find((p) => p.id === state.lastMove?.playerId);
		if (!move || !player) return [];
		const lines = [`${player.name.toUpperCase()} rolled ${move.dice.join(" + ")} = ${move.total}.`];
		if (move.escaped) lines.push(`${player.name.toUpperCase()} broke the Event Horizon lock.`);
		if (move.warpFrom !== null && move.warpTo !== null) {
			lines.push(`${player.name.toUpperCase()} warped via Wormhole ${move.warpFrom} → Sector ${move.warpTo}.`);
		}
		if (move.passedEarth && move.earthPayout > 0) lines.push(`Earth Flyby: +${move.earthPayout} CR Mission Grant credited.`);
		if (move.trapped && !move.escaped) lines.push(`Event Horizon lock — roll doubles or burn 50 CR thruster fuel.`);
		return lines;
	}

	async function handleRoll() {
		if (!game || rolled || animating) return;
		const gen = ++generation;
		const stale = () => gen !== generation;
		let dice: readonly [number, number] | undefined;
		if (queueIndex < diceQueue.length) {
			dice = diceQueue[queueIndex];
			queueIndex++;
		}
		let nextState: GameState;
		try {
			nextState = rollDiceAndMove(game, { dice, rng: () => Math.random() });
		} catch (err) {
			log = [...log, `Roll rejected: ${err instanceof Error ? err.message : "unknown error"}`];
			return;
		}
		const move = nextState.lastMove;
		if (!move) return;
		const playerId = move.playerId;
		game = nextState;
		diceValues = move.dice;
		rolled = true;
		animating = true;
		if (reducedMotion) {
			visualPositions = settledPositions(nextState);
			animating = false;
			log = [...log, ...describeMove(nextState)];
			return;
		}
		diceAnimating = true;
		const willWarp = move.warpFrom !== null && move.warpTo !== null;
		const plan = planFlight(move.total, willWarp, move.trapped);
		const specialMs = willWarp ? plan.warpMs : move.trapped ? plan.blackHoleMs : 0;
		await sleep(plan.diceMs);
		if (stale()) return;
		diceAnimating = false;
		if (!move.moved) {
			await sleep(plan.arrivalMs);
			if (stale()) return;
			animating = false;
			log = [...log, ...describeMove(nextState)];
			return;
		}
		// A special beat (warp / black-hole capture) opens while the ship is
		// still on its final steps so the whole turn fits the budget.
		let specialTriggerStep: number | null = null;
		const openSpecial = (): void => {
			if (willWarp && move.warpFrom !== null) tileEffects = { ...tileEffects, [move.warpFrom]: "warp" };
			if (move.trapped) tileEffects = { ...tileEffects, 14: "black-hole" };
		};
		for (let step = 1; step <= move.total; step++) {
			if (stale()) return;
			if (
				specialTriggerStep === null &&
				specialMs > 0 &&
				plan.specialOverlapMs > 0 &&
				(move.total - step + 1) * plan.stepMs >= plan.specialOverlapMs &&
				(move.total - step) * plan.stepMs < plan.specialOverlapMs
			) {
				specialTriggerStep = step;
				openSpecial();
			}
			visualPositions = { ...visualPositions, [playerId]: (move.from + step) % 28 };
			hoppingPlayerId = playerId;
			await sleep(plan.stepMs);
			if (stale()) return;
			hoppingPlayerId = null;
		}
		if (specialMs > 0) {
			if (specialTriggerStep === null) openSpecial();
			const elapsedOverlap =
				specialTriggerStep === null ? 0 : (move.total - specialTriggerStep + 1) * plan.stepMs;
			if (willWarp && move.warpTo !== null) {
				visualPositions = { ...visualPositions, [playerId]: move.warpTo };
			}
			await sleep(Math.max(0, specialMs - elapsedOverlap));
			if (stale()) return;
			const effectTile = willWarp ? move.warpFrom : 14;
			if (effectTile !== null) {
				tileEffects = { ...tileEffects };
				delete tileEffects[effectTile];
			}
		}
		if (move.passedEarth) {
			tileEffects = { ...tileEffects, 0: "earth" };
			setTimeout(() => {
				if (!stale()) {
					tileEffects = { ...tileEffects };
					delete tileEffects[0];
				}
			}, 700);
		}
		await sleep(plan.arrivalMs);
		if (stale()) return;
		animating = false;
		log = [...log, ...describeMove(nextState)];
	}

	function handleEndTurn() {
		if (!game || !rolled || animating) return;
		generation++;
		game = endTurn(game);
		rolled = false;
		diceValues = null;
		visualPositions = settledPositions(game);
		const next = game.players[game.currentPlayerIndex];
		if (next) log = [...log, `Turn passes to ${next.name.toUpperCase()}.`];
	}

	function handlePayEscape() {
		if (!game || animating) return;
		try {
			game = payBlackHoleEscape(game);
			log = [...log, `${game.players[game.currentPlayerIndex]?.name.toUpperCase() ?? "SHIP"} burned 50 CR thruster fuel and escaped.`];
		} catch (err) {
			log = [...log, `Escape refused: ${err instanceof Error ? err.message : "unknown error"}`];
		}
	}

	onMount(() => {
		diceQueue = parseDiceQueue(new URLSearchParams(window.location.search).get("dice"));
		const media = window.matchMedia("(prefers-reduced-motion: reduce)");
		reducedMotion = media.matches;
		const onChange = (event: MediaQueryListEvent): void => {
			reducedMotion = event.matches;
		};
		media.addEventListener("change", onChange);
		return (): void => {
			generation++;
			media.removeEventListener("change", onChange);
		};
	});
</script>

{#if screen === "setup"}
	<SetupScreen bind:playerCount onLaunch={launch} />
{:else if game}
	{@const currentGame = game}
	<div class="game-shell">
		<Board
			state={currentGame}
			{visualPositions}
			{hoppingPlayerId}
			{tileEffects}
		>
			{#snippet deck()}
				<div class="desktop-deck">
					<CommandDeck
						state={currentGame}
						{log}
						{rolled}
						{animating}
						{diceValues}
						{diceAnimating}
						{visualPositions}
						onRoll={handleRoll}
						onEndTurn={handleEndTurn}
						onPayEscape={handlePayEscape}
						onNewGame={newGame}
					/>
				</div>
			{/snippet}
		</Board>
		<div class="mobile-deck">
			<CommandDeck
				state={currentGame}
				{log}
				{rolled}
				{animating}
				{diceValues}
				{diceAnimating}
				{visualPositions}
				onRoll={handleRoll}
				onEndTurn={handleEndTurn}
				onPayEscape={handlePayEscape}
				onNewGame={newGame}
			/>
		</div>
	</div>
{/if}

<style>
	.game-shell {
		height: 100dvh;
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 8px;
		background: var(--background);
	}
	.desktop-deck {
		flex: 1;
		min-height: 0;
		display: flex;
	}
	.mobile-deck {
		display: none;
	}
	@media (max-width: 640px) {
		.game-shell {
			height: 100dvh;
		}
		.game-shell :global(.board-frame) {
			height: 64dvh;
			flex: none;
		}
		.desktop-deck {
			display: none;
		}
		:global(.deck-cell) {
			display: none;
		}
		.mobile-deck {
			display: flex;
			flex: 1;
			min-height: 0;
		}
	}
</style>
