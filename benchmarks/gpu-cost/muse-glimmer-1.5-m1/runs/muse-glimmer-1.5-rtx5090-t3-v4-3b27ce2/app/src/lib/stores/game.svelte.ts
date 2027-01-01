import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "$lib/engine/game";
import type { GameState, RollResult } from "$lib/engine/types";
import { planChoreography } from "./choreo";

function wait(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

function prefersReducedMotion(): boolean {
	return (
		typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
	);
}

interface DiceSource {
	next(): readonly [number, number];
}

/** `?rolls=3,4,2,2,...` flat die values (test seam); else `?seed=N` LCG; else Math.random. */
function makeDiceSource(): DiceSource {
	const params = new URLSearchParams(window.location.search);
	const rollsParam = params.get("rolls");
	if (rollsParam) {
		const values = rollsParam
			.split(",")
			.map(Number)
			.filter((v) => Number.isInteger(v) && v >= 1 && v <= 6);
		let cursor = 0;
		return {
			next() {
				if (cursor + 1 >= values.length)
					return [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)] as const;
				const pair: [number, number] = [values[cursor] ?? 1, values[cursor + 1] ?? 1];
				cursor += 2;
				return pair;
			},
		};
	}
	const seed = params.get("seed");
	if (seed !== null) {
		let state = Number.parseInt(seed, 10) >>> 0 || 1;
		const draw = () => {
			state = (state * 1664525 + 1013904223) >>> 0;
			return 1 + Math.floor((state / 4294967296) * 6);
		};
		return { next: () => [draw(), draw()] as const };
	}
	return {
		next: () => [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)] as const,
	};
}

class GameStore {
	game = $state<GameState | null>(null);
	/** Animated ship positions; converges to `game` positions after choreography. */
	displayPositions = $state<number[]>([]);
	busy = $state(false);
	diceFaces = $state<readonly [number, number]>([1, 1]);
	diceRolling = $state(false);
	lastResult = $state<RollResult | null>(null);
	log = $state<string[]>([]);
	earthFlyby = $state(false);

	private generation = 0;
	private diceSource: DiceSource | null = null;

	startGame(playerCount: number): void {
		this.generation += 1;
		this.game = createGame(playerCount);
		this.displayPositions = this.game.players.map(() => 0);
		this.busy = false;
		this.diceRolling = false;
		this.diceFaces = [1, 1];
		this.lastResult = null;
		this.earthFlyby = false;
		this.diceSource = makeDiceSource();
		this.log = [
			`Mission started — ${playerCount} commanders aboard. ${this.game.players[0]?.name} takes the first roll.`,
		];
	}

	backToSetup(): void {
		this.generation += 1;
		this.game = null;
		this.busy = false;
		this.diceRolling = false;
		this.earthFlyby = false;
	}

	private pushLog(entry: string): void {
		this.log = [entry, ...this.log].slice(0, 30);
	}

	async roll(): Promise<void> {
		if (!this.game || this.busy || !this.diceSource) return;
		const gen = this.generation;
		const playerId = this.game.currentPlayerIndex;
		const { state, result } = rollDiceAndMove(this.game, () => this.diceSource?.next() ?? [1, 1]);
		// Engine settles synchronously; the view choreographs toward it.
		this.game = state;
		this.lastResult = result;
		this.busy = true;
		const player = state.players[playerId];
		if (!player) return;
		this.pushLog(
			result.trapped && result.steps.length === 0
				? `${player.name} rolled ${result.dice.join(" + ")} — Event Horizon lock, still trapped.`
				: result.escaped
					? `${player.name} escaped the Black Hole and moved ${result.total} sectors.`
					: `${player.name} rolled ${result.dice.join(" + ")} and moved ${result.total} sectors.`,
		);
		if (result.wormhole) {
			this.pushLog(
				result.wormhole === "alpha"
					? `${player.name} warped via Wormhole Alpha → Sector 21`
					: `${player.name} warped via Wormhole Beta → Sector 07`,
			);
		}
		if (result.passedEarth) this.pushLog("Earth Flyby: +200 CR Mission Grant credited");
		if (result.autoPaid)
			this.pushLog(`${player.name} auto-paid 50 CR thruster fuel on the 3rd trapped turn`);
		if (result.trapped && result.steps.length > 0)
			this.pushLog(`Event Horizon lock — roll doubles or burn 50 CR thruster fuel`);

		const plan = planChoreography(result, prefersReducedMotion());
		let flybyStarted = false;
		const startFlyby = (): void => {
			if (flybyStarted || plan.flybyMs === 0) return;
			flybyStarted = true;
			this.earthFlyby = true;
			// Concurrent beat: clears on its own timer, never blocks flight.
			void wait(plan.flybyMs).then(() => {
				if (gen === this.generation) this.earthFlyby = false;
			});
		};

		this.diceRolling = true;
		await wait(plan.diceMs);
		if (gen !== this.generation) return;
		this.diceRolling = false;
		this.diceFaces = result.dice;
		for (const step of result.steps) {
			await wait(plan.perTileMs);
			if (gen !== this.generation) return;
			this.displayPositions[playerId] = step;
			if (result.passedEarth && step === 0) startFlyby();
		}
		if (result.wormhole) {
			// Beta warp passes Earth without a dice step on 0: flyby rides the warp.
			if (result.passedEarth) startFlyby();
			await wait(plan.warpMs);
			if (gen !== this.generation) return;
			this.displayPositions[playerId] = player.position;
		}
		if (plan.captureMs > 0) {
			await wait(plan.captureMs);
			if (gen !== this.generation) return;
		}
		await wait(plan.arrivalMs);
		if (gen !== this.generation) return;
		this.busy = false;
	}

	endTurn(): void {
		if (!this.game || this.busy) return;
		const next = endTurn(this.game);
		this.game = next;
		const player = next.players[next.currentPlayerIndex];
		if (player) this.pushLog(`${player.name} takes command.`);
	}

	payEscape(): void {
		if (!this.game || this.busy) return;
		const { state, ok } = payBlackHoleEscape(this.game);
		if (!ok) return;
		this.game = state;
		this.pushLog(
			`${state.players[state.currentPlayerIndex]?.name} burned 50 CR thruster fuel to escape.`,
		);
	}
}

export const gameStore = new GameStore();
