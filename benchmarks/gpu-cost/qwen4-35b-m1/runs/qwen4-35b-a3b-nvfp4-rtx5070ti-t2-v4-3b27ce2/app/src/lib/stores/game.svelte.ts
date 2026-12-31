/**
 * Reactive Svelte 5 wrapper over the pure engine.
 *
 * Engine state settles synchronously; this store additionally drives the
 * view-layer choreography (dice tumble → tile-by-tile flight → warp /
 * capture / Earth-flyby beats) toward the settled state. All queued beats
 * are generation-guarded so New Game / unmount cancel them cleanly.
 */
import { spaceAt } from "$lib/engine/board";
import {
	createGame,
	createSeededRng,
	DEFAULT_STARTING_CREDITS,
	endTurn,
	escapeBlackHole,
	rollDiceAndMove,
} from "$lib/engine/game";
import { BOARD_SIZE, type DiceResult, type DiceRng, type GameState } from "$lib/engine/types";
import { planRollMotion, prefersReducedMotion, type RollTurnPlan } from "$lib/motion/choreography";

export type Screen = "setup" | "board";
export type ChoreoPhase = "idle" | "dice" | "settle" | "flight" | "warp" | "capture" | "arrival";
export type FxKind = "earth-grant" | "capture" | "fuel";

export interface FxEvent {
	kind: FxKind;
	tile: number;
	nonce: number;
}

export interface FlightState {
	player: number;
	hopMs: number;
	/** -1 | 0 | 1 — banking direction of the current hop. */
	bank: number;
}

const LOG_LIMIT = 24;

class GameStore {
	game = $state<GameState | null>(null);
	screen = $state<Screen>("setup");

	// — view choreography —
	display = $state<number[]>([]);
	phase = $state<ChoreoPhase>("idle");
	dice = $state<DiceResult | null>(null);
	rollNonce = $state(0);
	/** Current dice-tumble beat duration (ms) for the tray animation. */
	tumbleMs = $state(750);
	flight = $state<FlightState | null>(null);
	/** Wormhole beat endpoints for the portal FX overlay. */
	warp = $state<{ from: number; to: number } | null>(null);
	teleport = $state(false);
	fx = $state<FxEvent | null>(null);
	/** E2E settled seam: incremented once per resolved roll action. */
	resolvedRolls = $state(0);
	log = $state<string[]>([]);
	seeded = $state(false);

	busy = $derived(this.phase !== "idle");
	testSeed = $state<number | null>(null);

	private rng: DiceRng = Math.random;
	private generation = 0;
	private timers: number[] = [];
	private fxNonce = 0;

	/** Reads the `?testSeed=` runtime seam (E2E dice determinism). */
	init(): void {
		if (typeof window === "undefined") return;
		const params = new URLSearchParams(window.location.search);
		const raw = params.get("testSeed");
		const parsed = raw === null ? Number.NaN : Number(raw);
		if (Number.isFinite(parsed)) {
			this.testSeed = Math.trunc(parsed);
			this.rng = createSeededRng(this.testSeed);
			this.seeded = true;
		}
	}

	dispose(): void {
		this.cancelChoreography();
	}

	startGame(playerCount: 2 | 3 | 4): void {
		this.cancelChoreography();
		if (this.testSeed !== null) {
			this.rng = createSeededRng(this.testSeed);
		} else {
			this.rng = Math.random;
		}
		this.game = createGame(playerCount);
		this.display = Array.from({ length: playerCount }, () => 0);
		this.phase = "idle";
		this.dice = null;
		this.flight = null;
		this.warp = null;
		this.teleport = false;
		this.fx = null;
		this.resolvedRolls = 0;
		this.screen = "board";
		this.log = [
			`MISSION START — ${String(playerCount)} commanders deployed at Earth (Sector 00)`,
			`Reserves: ${DEFAULT_STARTING_CREDITS} CR each · fly the 28-sector ring clockwise`,
		];
	}

	newGame(): void {
		this.cancelChoreography();
		this.game = null;
		this.screen = "setup";
		this.display = [];
		this.phase = "idle";
		this.dice = null;
		this.flight = null;
		this.warp = null;
		this.teleport = false;
		this.fx = null;
		this.resolvedRolls = 0;
		this.log = [];
	}

	/** Canonical turn action: engine settles first, choreography plays after. */
	roll(): void {
		const game = this.game;
		if (!game || game.rolledThisTurn || this.phase !== "idle") return;
		const playerIndex = game.currentPlayerIndex;
		const before = game.players[playerIndex];
		if (!before) return;

		const settled = rollDiceAndMove(game, this.rng);
		const result = settled.lastRoll;
		if (!result) return;
		const after = settled.players[playerIndex];
		if (!after) return;

		this.game = settled;
		this.dice = result;
		this.rollNonce += 1;
		this.resolvedRolls += 1;

		const plan = planRollMotion(before, after, result.total, prefersReducedMotion());
		this.dispatchLog(before.name, result, before, after, plan);
		this.runChoreography(playerIndex, before, after, plan);
	}

	/** Optional explicit escape: burn fuel instead of rolling for doubles. */
	burnFuel(): void {
		const game = this.game;
		if (!game || game.rolledThisTurn || this.phase !== "idle") return;
		const active = game.players[game.currentPlayerIndex];
		if (!active?.inBlackHole) return;
		this.game = escapeBlackHole(game);
		this.fireFx("fuel", active.position);
		this.pushLog(`Thruster fuel burned: −50 CR — ${active.name} breaks free`);
	}

	endTurnAction(): void {
		const game = this.game;
		if (!game || this.phase !== "idle") return;
		this.game = endTurn(game);
		this.dice = null;
	}

	// ————— internals —————

	private dispatchLog(
		name: string,
		result: DiceResult,
		before: { position: number; inBlackHole: boolean; credits: number },
		after: { position: number; inBlackHole: boolean; credits: number; blackHoleTurns: number },
		plan: RollTurnPlan,
	): void {
		const [d1, d2] = result.dice;
		this.pushLog(`${name} rolls ${String(d1)} + ${String(d2)} = ${String(result.total)}`);
		if (plan.special === "hold") {
			this.pushLog(
				`Event Horizon hold — ${name} turns ${String(after.blackHoleTurns)}/3, fuel intact`,
			);
			return;
		}
		if (plan.special === "fuelBurn") {
			// Third trapped turn: fuel auto-burned, ship freed in place at 14.
			this.pushLog(`Fuel reserves auto-burned: −50 CR — ${name} breaks free of the event horizon`);
			this.pushLog(`Hull holds Sector 14 — free to fly on the next turn`);
			return;
		}
		if (before.inBlackHole && result.doubles) {
			this.pushLog(`Doubles! ${name} shakes off the event horizon`);
		}
		if (!before.inBlackHole && after.inBlackHole) {
			this.pushLog(`Event Horizon lock — ${name} trapped at Sector 14`);
			return;
		}
		if (plan.special === "warp") {
			const gate = before.position + result.total === 21 ? "Beta" : "Alpha";
			this.pushLog(
				`Wormhole ${gate}: ${name} streaks Sector ${String(before.position)} → Sector ${String(after.position)}`,
			);
		}
		if (plan.earthHop !== null || plan.special === "warp") {
			const earned = after.credits - before.credits;
			if (earned >= 200) {
				this.pushLog(`Earth flyby: +200 CR mission grant credited to ${name}`);
			}
		}
		const sector = spaceAt(after.position);
		this.pushLog(
			`${name} docks Sector ${String(after.position).padStart(2, "0")} — ${sector.name}`,
		);
	}

	private runChoreography(
		playerIndex: number,
		before: { position: number },
		after: { position: number },
		plan: RollTurnPlan,
	): void {
		if (plan.reduced) {
			// Instant collapse: settled state is already applied; no beats.
			this.tumbleMs = 0;
			this.display[playerIndex] = after.position;
			this.fx = null;
			this.warp = null;
			return;
		}

		const { diceMs, settleMs, hopMs, arrivalMs, warpMs, captureMs } = plan;
		this.tumbleMs = diceMs;
		this.phase = "dice";
		const flightStart = diceMs + settleMs;
		this.schedule(() => {
			this.phase = "settle";
		}, diceMs);

		if (plan.special === "hold" || plan.special === "fuelBurn") {
			// Stationary beats: the ship never leaves Sector 14. Only the
			// consuming auto-burn turn flashes the fuel FX.
			const burnsFuel = plan.special === "fuelBurn";
			this.schedule(() => {
				if (burnsFuel) this.fireFx("fuel", after.position);
				this.phase = "arrival";
			}, flightStart);
			this.schedule(() => {
				this.phase = "idle";
				this.fx = null;
			}, flightStart + arrivalMs);
			return;
		}

		this.schedule(() => {
			this.phase = "flight";
			this.flight = { player: playerIndex, hopMs, bank: 0 };
		}, flightStart);

		// Tile-by-tile hops.
		for (let hop = 1; hop <= plan.steps; hop += 1) {
			const at = flightStart + hop * hopMs;
			this.schedule(() => {
				const target = (before.position + hop) % BOARD_SIZE;
				this.display[playerIndex] = target;
				this.flight = {
					player: playerIndex,
					hopMs,
					bank: this.bankFor(before.position + hop - 1, target),
				};
				if (plan.earthHop === hop) {
					this.fireFx("earth-grant", 0);
				}
			}, at);
		}

		const flightEnd = flightStart + plan.steps * hopMs;
		let arrivalStart = flightEnd;
		if (plan.special === "warp") {
			const warpFrom = (before.position + plan.steps) % BOARD_SIZE;
			this.schedule(() => {
				this.phase = "warp";
				this.warp = { from: warpFrom, to: after.position };
			}, flightEnd);
			this.schedule(
				() => {
					this.teleport = true;
					this.display[playerIndex] = after.position;
				},
				flightEnd + Math.round(warpMs * 0.55),
			);
			this.schedule(() => {
				this.teleport = false;
				this.phase = "arrival";
				this.warp = null;
			}, flightEnd + warpMs);
			arrivalStart = flightEnd + warpMs;
		} else if (plan.special === "capture") {
			this.schedule(() => {
				this.phase = "capture";
				this.fireFx("capture", 14);
			}, flightEnd);
			this.schedule(() => {
				this.phase = "arrival";
			}, flightEnd + captureMs);
			arrivalStart = flightEnd + captureMs;
		} else {
			this.schedule(() => {
				this.phase = "arrival";
			}, flightEnd);
		}

		this.schedule(() => {
			this.phase = "idle";
			this.flight = null;
			this.fx = null;
		}, arrivalStart + arrivalMs);
	}

	private bankFor(fromTile: number, toTile: number): number {
		// Bottom edge travels left, top edge right; sides pitch instead.
		const fromRow = Math.floor(fromTile / 7);
		const toRow = Math.floor(toTile / 7);
		if (fromRow !== toRow) return 0;
		return toTile < fromTile ? -1 : 1;
	}

	private fireFx(kind: FxKind, tile: number): void {
		this.fxNonce += 1;
		this.fx = { kind, tile, nonce: this.fxNonce };
	}

	private pushLog(line: string): void {
		this.log = [line, ...this.log].slice(0, LOG_LIMIT);
	}

	private schedule(fn: () => void, ms: number): void {
		const generation = this.generation;
		const id = window.setTimeout(() => {
			this.timers = this.timers.filter((t) => t !== id);
			if (generation === this.generation) fn();
		}, ms);
		this.timers.push(id);
	}

	private cancelChoreography(): void {
		this.generation += 1;
		for (const id of this.timers) window.clearTimeout(id);
		this.timers = [];
	}
}

export const gameStore = new GameStore();
