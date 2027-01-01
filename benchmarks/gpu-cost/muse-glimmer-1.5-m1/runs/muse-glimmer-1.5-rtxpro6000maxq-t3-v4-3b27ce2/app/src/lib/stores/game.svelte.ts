import { createGame, endTurn, escapeBlackHole, rollDiceAndMove } from "$lib/engine/game";
import type { GameState } from "$lib/engine/types";

export function parseDiceQueue(raw: string | null): [number, number][] {
	if (!raw) return [];
	const queue: [number, number][] = [];
	for (const pair of raw.split(";")) {
		const parts = pair.split(",");
		const a = Number(parts[0]);
		const b = Number(parts[1]);
		if (Number.isInteger(a) && Number.isInteger(b) && a >= 1 && a <= 6 && b >= 1 && b <= 6) {
			queue.push([a, b]);
		}
	}
	return queue;
}

export function reducedMotion(): boolean {
	return (
		typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
	);
}

/**
 * Combined pacing budget (DESIGN-BRIEF §5, ≤3.2s worst case): dice 700ms
 * (650 tumble + settle) + scaled per-tile flight + warp/capture beat +
 * 200ms arrival. Per-tile time shrinks as the roll grows so a 12-step roll
 * with a warp still lands under 3.2s; single steps stay ≥160ms.
 */
export function choreoTiming(steps: number, hasWarp: boolean, hasCapture: boolean) {
	const special = (hasWarp ? 550 : 0) + (hasCapture ? 550 : 0);
	const diceMs = reducedMotion() ? 0 : 700;
	const arrivalMs = reducedMotion() ? 0 : 200;
	const flightBudget = Math.max(0, 3200 - diceMs - special - arrivalMs);
	const perTile = reducedMotion()
		? 0
		: Math.min(200, Math.max(160, Math.floor(flightBudget / Math.max(1, steps))));
	return {
		diceMs,
		perTile,
		specialMs: special,
		arrivalMs,
		total: diceMs + perTile * steps + special + arrivalMs,
	};
}

class GameStore {
	screen = $state<"setup" | "board">("setup");
	playerCount = $state<2 | 3 | 4>(2);
	state = $state<GameState | null>(null);
	log = $state<string[]>([]);
	animating = $state(false);
	diceDisplay = $state<[number, number] | null>(null);
	diceTumbling = $state(false);
	animPosition = $state<Record<number, number>>({});
	flyingPlayerId = $state<number | null>(null);
	private diceQueue: [number, number][] = [];
	private generation = 0;
	private timers: ReturnType<typeof setTimeout>[] = [];

	get activePlayer() {
		if (!this.state) return null;
		return this.state.players[this.state.currentPlayerIndex] ?? null;
	}

	setDiceQueue(queue: [number, number][]): void {
		this.diceQueue = [...queue];
	}

	startGame(count: 2 | 3 | 4): void {
		this.cancel();
		this.playerCount = count;
		this.state = createGame(count);
		this.animPosition = Object.fromEntries(this.state.players.map((p) => [p.id, p.position]));
		this.diceDisplay = null;
		this.log = [`Mission launched — ${count} commanders on the 28-sector ring.`];
		this.screen = "board";
	}

	newGame(): void {
		this.cancel();
		this.state = null;
		this.screen = "setup";
		this.log = [];
		this.diceDisplay = null;
		this.animPosition = {};
	}

	private cancel(): void {
		this.generation += 1;
		for (const t of this.timers) clearTimeout(t);
		this.timers = [];
		this.animating = false;
		this.diceTumbling = false;
		this.flyingPlayerId = null;
	}

	private later(fn: () => void, ms: number): void {
		const gen = this.generation;
		const t = setTimeout(() => {
			if (gen === this.generation) fn();
		}, ms);
		this.timers.push(t);
	}

	private syncAnim(): void {
		if (!this.state) return;
		for (const p of this.state.players) this.animPosition[p.id] = p.position;
	}

	roll(): void {
		if (!this.state || this.animating) return;
		const queued = this.diceQueue.shift();
		// Engine settles synchronously; choreography animates toward it.
		const result = queued
			? rollDiceAndMove(this.state, queued)
			: rollDiceAndMove(this.state, undefined, () => Math.random());
		const playerId = this.state.currentPlayerIndex;
		this.state = result.state;
		this.diceDisplay = result.roll;
		for (const e of result.events) this.log = [...this.log, e.message];
		if (reducedMotion()) {
			this.syncAnim();
			return;
		}
		this.animating = true;
		this.diceTumbling = true;
		const hasWarp = result.events.some((e) => e.kind === "wormhole");
		const hasCapture = result.events.some((e) => e.kind === "black-hole-capture");
		const steps = Math.max(0, result.path.length - 1);
		const timing = choreoTiming(steps, hasWarp, hasCapture);
		this.flyingPlayerId = playerId;
		this.later(() => {
			this.diceTumbling = false;
			if (steps === 0) {
				this.later(() => {
					this.animating = false;
					this.flyingPlayerId = null;
				}, timing.arrivalMs);
				return;
			}
			result.path.forEach((pos, i) => {
				this.later(
					() => {
						this.animPosition[playerId] = pos;
					},
					timing.diceMs + i * timing.perTile,
				);
			});
			this.later(
				() => {
					this.animating = false;
					this.flyingPlayerId = null;
				},
				timing.diceMs + steps * timing.perTile + timing.specialMs + timing.arrivalMs,
			);
		}, timing.diceMs);
	}

	endTurn(): void {
		if (!this.state || this.animating) return;
		this.cancel();
		this.state = endTurn(this.state);
		this.syncAnim();
		if (this.activePlayer)
			this.log = [...this.log, `Turn handoff — ${this.activePlayer.name} assumes command.`];
	}

	payEscape(): void {
		if (!this.state || this.animating) return;
		const before = this.activePlayer;
		if (!before?.inBlackHole) return;
		const next = escapeBlackHole(this.state);
		if (next.players[before.id]?.inBlackHole) return;
		this.state = next;
		this.log = [
			...this.log,
			`${before.name} burns 50 CR thruster fuel and escapes the Event Horizon`,
		];
	}
}

export const gameStore = new GameStore();
