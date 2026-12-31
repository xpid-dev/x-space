/**
 * Reactive game session — Svelte 5 runes wrapper over the pure engine.
 * Owns: screen routing (Setup first, always), the settled GameState, the
 * dispatch log, and the deterministic dice seam for E2E:
 *
 *  - `?seed=<int>`   → mulberry32 sequence (reproducible randomness)
 *  - `?rolls=a,b|c,d` → forced 2d6 pairs, consumed in order (takes precedence)
 *
 * The seam is read once at module init from the URL — never monkey-patches
 * Math.random (docs/ENGINEERING.md §3).
 */
import { EARTH_GRANT, FUEL_COST } from "$lib/engine/board";
import { activePlayer, createGame, endTurn, rollDiceAndMove } from "$lib/engine/game";
import type { DiceRng, GameState, RollOutcome } from "$lib/engine/types";

export type Screen = "setup" | "board";
export type PlayerCount = 2 | 3 | 4;

export type LogTone = "info" | "grant" | "hazard" | "warp";

export interface LogEntry {
	id: number;
	text: string;
	tone: LogTone;
}

/** Deterministic PRNG (mulberry32) for the `?seed=` seam. */
export function mulberry32(seed: number): DiceRng {
	let a = seed >>> 0;
	return () => {
		a |= 0;
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

interface TestSeam {
	seed: number | null;
	forced: [number, number][];
}

function readTestSeam(): TestSeam {
	const fallback: TestSeam = { seed: null, forced: [] };
	if (typeof window === "undefined") return fallback;
	const params = new URLSearchParams(window.location.search);
	const seedRaw = params.get("seed");
	const seed = seedRaw !== null && /^\d+$/.test(seedRaw) ? Number(seedRaw) : null;
	const forced: [number, number][] = [];
	const rollsRaw = params.get("rolls");
	if (rollsRaw) {
		for (const pair of rollsRaw.split("|")) {
			const match = /^([1-6]),([1-6])$/.exec(pair);
			if (match) forced.push([Number(match[1]), Number(match[2])]);
		}
	}
	return { seed, forced };
}

class GameSession {
	screen = $state<Screen>("setup");
	game = $state<GameState | null>(null);
	/** True while the view-layer choreography is playing the latest roll. */
	busy = $state(false);
	/** True once the active player has rolled but not yet ended their turn. */
	rolledThisTurn = $state(false);
	/** Increments per settled roll; Board watches it to run choreography. */
	rollSeq = $state(0);
	lastOutcome = $state<RollOutcome | null>(null);
	/** Active player position before the latest roll (flight animation origin). */
	lastFromPos = $state(0);
	log = $state<LogEntry[]>([]);

	#rng: DiceRng;
	#forced: [number, number][];
	#logId = 0;

	constructor() {
		const seam = readTestSeam();
		this.#rng = seam.seed !== null ? mulberry32(seam.seed) : Math.random;
		this.#forced = seam.forced;
	}

	/** The commander whose turn it is (null outside the board screen). */
	get active() {
		return this.game ? activePlayer(this.game) : null;
	}

	start(playerCount: PlayerCount): void {
		this.game = createGame(playerCount);
		this.screen = "board";
		this.busy = false;
		this.rolledThisTurn = false;
		this.rollSeq = 0;
		this.lastOutcome = null;
		this.lastFromPos = 0;
		this.#logId = 0;
		this.log = [
			{
				id: this.#logId++,
				text: `MISSION START — ${String(playerCount)} commanders deployed to Earth orbit.`,
				tone: "info",
			},
		];
	}

	/** Abort any in-flight choreography and return to Setup (New Game). */
	newGame(): void {
		this.game = null;
		this.screen = "setup";
		this.busy = false;
		this.rolledThisTurn = false;
		this.lastOutcome = null;
		this.log = [];
	}

	/**
	 * Settle the engine immediately and hand the replay input to the view.
	 * Returns false when no roll is legal (busy / no game).
	 */
	rollTurn(): boolean {
		if (!this.game || this.busy || this.rolledThisTurn) return false;
		const from = activePlayer(this.game).pos;
		const { state, outcome } = rollDiceAndMove(this.game, this.#rngForTurn());
		this.game = state;
		this.lastOutcome = outcome;
		this.lastFromPos = from;
		this.rollSeq += 1;
		this.busy = true;
		this.rolledThisTurn = true;
		this.#logOutcome(outcome);
		return true;
	}

	/** Advance to the next commander (called after the roll settles). */
	endTurn(): void {
		if (!this.game || this.busy || !this.rolledThisTurn) return;
		const prev = activePlayer(this.game);
		this.game = endTurn(this.game);
		this.rolledThisTurn = false;
		const next = activePlayer(this.game);
		const entry: LogEntry = {
			id: this.#logId++,
			text: `${prev.name} hands command to ${next.name}.`,
			tone: "info",
		};
		this.log = [...this.log, entry].slice(-40);
	}

	/** Choreography director calls this when the turn has fully settled. */
	markSettled(): void {
		this.busy = false;
	}

	#rngForTurn(): DiceRng {
		const forced = this.#forced.shift();
		if (forced) {
			// Encode the forced pair through the same (v − 0.5) / 6 mapping the
			// engine's 2d6 decoder inverts — engine stays untouched.
			const seq = [(forced[0] - 0.5) / 6, (forced[1] - 0.5) / 6];
			let i = 0;
			return () => {
				const v = seq[i % 2];
				if (v === undefined) throw new Error("forced roll sequence exhausted");
				i += 1;
				return v;
			};
		}
		return this.#rng;
	}

	#logOutcome(outcome: RollOutcome): void {
		const game = this.game;
		if (!game) return;
		const player = game.players[outcome.playerId];
		if (!player) return;
		const entries: LogEntry[] = [];
		const push = (text: string, tone: LogTone): void => {
			entries.push({ id: this.#logId++, text, tone });
		};

		if (outcome.escapedDoubles) {
			push(`${player.name} broke the Event Horizon lock with doubles!`, "warp");
		} else if (outcome.autoPaid) {
			push(
				`${player.name} burned ${String(FUEL_COST)} CR thruster fuel — auto-pay, turn 3.`,
				"hazard",
			);
		} else if (outcome.fuelPaid !== null) {
			push(`${player.name} burned ${String(FUEL_COST)} CR thruster fuel.`, "hazard");
		} else if (outcome.trapped && outcome.path.length === 0) {
			const turns = player.blackHoleTurns;
			push(`Gravity well holds — ${player.name} remains trapped (${String(turns)}/3).`, "hazard");
		}

		if (outcome.warped && outcome.warpFrom !== null && outcome.warpTo !== null) {
			const gate = outcome.warpFrom === 7 ? "Wormhole Alpha" : "Wormhole Beta";
			push(
				`${player.name} warped via ${gate} → Sector ${String(outcome.warpTo).padStart(2, "0")}.`,
				"warp",
			);
		} else if (outcome.path.length > 0) {
			push(
				`${player.name} rolls ${String(outcome.roll.total)} — advancing to Sector ${String(outcome.finalPos).padStart(2, "0")}.`,
				"info",
			);
		}

		if (outcome.earthGrant) {
			push(`Earth Flyby: +${String(EARTH_GRANT)} CR Mission Grant credited.`, "grant");
		}
		if (outcome.trapped && outcome.path.length > 0) {
			push(
				`Event Horizon lock — roll doubles or burn ${String(FUEL_COST)} CR thruster fuel.`,
				"hazard",
			);
		}

		if (entries.length > 0) {
			this.log = [...this.log, ...entries].slice(-40);
		}
	}
}

export const gameSession = new GameSession();
