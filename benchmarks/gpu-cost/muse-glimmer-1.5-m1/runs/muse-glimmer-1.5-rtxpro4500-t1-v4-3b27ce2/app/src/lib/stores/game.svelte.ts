import {
	ARRIVAL_MS,
	DICE_SETTLE_MS,
	DICE_TUMBLE_MS,
	scaledBeats,
	splitFlight,
} from "$lib/components/board/choreography";
import { BOARD, spaceAt } from "$lib/engine/board";
import { createGame, endTurn, rollDiceAndMove } from "$lib/engine/game";
import type { DicePair, GameEvent, GameState, Player } from "$lib/engine/types";

/**
 * Reactive wrapper over the pure engine. The engine settles state
 * synchronously; this store plays the staged view-layer choreography
 * (dice tumble → tile-by-tile flight → warp/arrival beat) toward it.
 * Display positions are separate from settled positions: token elements
 * carry `data-position` = settled, `data-display-position` = animated.
 */

function parseDiceQueue(): DicePair[] {
	if (typeof window === "undefined") return [];
	const raw = new URLSearchParams(window.location.search).get("dice");
	if (!raw) return [];
	const queue: DicePair[] = [];
	for (const entry of raw.split(";")) {
		const parts = entry.split(",");
		const a = Number(parts[0]);
		const b = Number(parts[1]);
		if (
			parts.length === 2 &&
			Number.isInteger(a) &&
			Number.isInteger(b) &&
			a >= 1 &&
			a <= 6 &&
			b >= 1 &&
			b <= 6
		) {
			queue.push([a, b]);
		}
		// Invalid entries are ignored; the roll falls back to a random roll.
	}
	return queue;
}

function prefersReducedMotion(): boolean {
	return (
		typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
	);
}

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

export function formatEvent(event: GameEvent, players: readonly Player[]): string {
	const name = players[event.playerId]?.name ?? `Player ${event.playerId + 1}`;
	switch (event.type) {
		case "roll":
			return `${name} rolls ${event.dice[0]} + ${event.dice[1]} = ${event.total}`;
		case "earth-grant":
			return event.via === "warp"
				? `Wormhole warp crosses Earth — ${name} collects +200 CR Mission Grant`
				: `Earth Flyby: +200 CR Mission Grant credited to ${name}`;
		case "warp":
			return `${name} warped via ${spaceAt(event.from).name} → Sector ${String(event.to).padStart(2, "0")}`;
		case "trap":
			return `Event Horizon lock — ${name} trapped at the Black Hole. Roll doubles or burn 50 CR thruster fuel.`;
		case "escape":
			if (event.method === "doubles") return `${name} rolled doubles — Event Horizon escaped`;
			if (event.method === "pay")
				return `${name} burns 50 CR thruster fuel — Event Horizon escaped`;
			return `Third failed attempt — auto-paying 50 CR thruster fuel to free ${name}`;
		case "escape-fail":
			return `${name} fails to escape the Black Hole — attempt ${event.attempts}/3`;
		case "move":
			return `${name} → Sector ${String(event.to).padStart(2, "0")}`;
	}
}

class GameStore {
	screen: "setup" | "game" = $state("setup");
	state: GameState | null = $state(null);
	busy = $state(false);
	/** Animated (display) positions, distinct from settled `state` positions. */
	displayPositions: number[] = $state([]);
	diceFaces: DicePair = $state([1, 1]);
	dicePhase: "idle" | "tumbling" | "settled" = $state("idle");
	payEscapeArmed = $state(false);
	/** Tile currently flashing a warp/capture effect, or null. */
	fxTile: number | null = $state(null);
	log: string[] = $state([]);

	private generation = 0;
	private diceQueue: DicePair[] = parseDiceQueue();

	currentPlayer = $derived<Player | null>(
		this.state ? (this.state.players[this.state.currentPlayerIndex] ?? null) : null,
	);

	start(playerCount: 2 | 3 | 4): void {
		this.generation += 1;
		this.state = createGame(playerCount);
		this.displayPositions = this.state.players.map(() => 0);
		this.diceFaces = [1, 1];
		this.dicePhase = "settled";
		this.payEscapeArmed = false;
		this.fxTile = null;
		this.busy = false;
		this.log = [`Mission launched — ${playerCount} commanders on the ring. Good hunting.`];
		this.screen = "game";
	}

	newGame(): void {
		this.generation += 1;
		this.state = null;
		this.screen = "setup";
		this.busy = false;
		this.payEscapeArmed = false;
		this.fxTile = null;
		this.log = [];
		this.diceQueue = parseDiceQueue();
	}

	togglePayEscape(): void {
		if (this.busy) return;
		this.payEscapeArmed = !this.payEscapeArmed;
	}

	async roll(): Promise<void> {
		if (!this.state || this.busy) return;
		const gen = this.generation;
		const queued = this.diceQueue.shift();
		const result = rollDiceAndMove(this.state, queued, {
			payEscape: this.payEscapeArmed,
			rng: () => Math.random(),
		});
		this.state = result.state;
		this.payEscapeArmed = false;
		this.busy = true;
		this.diceFaces = result.state.lastRoll ?? [1, 1];
		for (const event of result.events) {
			if (event.type === "move") continue;
			this.log.push(formatEvent(event, result.state.players));
		}
		const playerId = result.state.currentPlayerIndex;
		const landed = result.state.players[playerId]?.position ?? 0;

		if (prefersReducedMotion()) {
			this.displayPositions = result.state.players.map((p) => p.position);
			this.dicePhase = "settled";
			this.busy = false;
			return;
		}

		this.dicePhase = "tumbling";
		await sleep(DICE_TUMBLE_MS);
		if (gen !== this.generation) return;
		this.dicePhase = "settled";
		await sleep(DICE_SETTLE_MS);
		if (gen !== this.generation) return;

		const { steps, warp } = splitFlight(result.path, result.warpFrom);
		const { stepMs, warpMs } = scaledBeats(steps.length, warp !== null);
		for (const tile of steps) {
			this.displayPositions[playerId] = tile;
			await sleep(stepMs);
			if (gen !== this.generation) return;
		}
		if (warp) {
			this.fxTile = warp.from;
			await sleep(warpMs);
			if (gen !== this.generation) return;
			this.displayPositions[playerId] = warp.to;
			this.fxTile = null;
		} else if (result.events.some((e) => e.type === "trap")) {
			this.fxTile = landed;
			await sleep(ARRIVAL_MS);
			if (gen !== this.generation) return;
			this.fxTile = null;
		} else if (steps.length > 0) {
			await sleep(ARRIVAL_MS);
			if (gen !== this.generation) return;
		}
		this.displayPositions = result.state.players.map((p) => p.position);
		this.busy = false;
	}

	endTurn(): void {
		if (!this.state || this.busy) return;
		this.state = endTurn(this.state);
		const next = this.currentPlayer;
		if (next) this.log.push(`Turn passes to ${next.name}.`);
	}
}

export const store = new GameStore();
export { BOARD };
