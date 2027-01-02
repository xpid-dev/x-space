/**
 * Pure headless movement engine — no Svelte, no DOM, no timers, no RNG
 * side effects (docs/2-milestone-poc.md §3). Dice values are injected so
 * tests stay deterministic; the view layer owns the live RNG.
 *
 * Documented two-way-door defaults (docs/ENGINEERING.md §1):
 *  - STARTING_CREDITS = 1500 CR (docs leave it open; used by standings strip).
 *  - FUEL_COST = 50 CR; auto fuel-pay fires on the 3rd trapped turn.
 *  - Fuel/rent a player cannot cover opens the M2 liquidation gate
 *    (phase "awaitingLiquidation"); balances never go negative.
 *  - Doubles do NOT grant an extra turn in M1 (not specified).
 *  - Wormhole warps never chain: resolution happens once per landing.
 */
import { EARTH_GRANT_CR, getSpace } from "./board";
import { createDecks } from "./cards";
import { appendLog, LOG_CAP } from "./log";
import { evaluateTurnLimit, quickStartDeal, TURN_LIMIT_ROUNDS } from "./modifiers";
import {
	type AiProfileId,
	BOARD_LENGTH,
	type DiceRoll,
	type GameModifiers,
	type GameState,
	type HullClass,
	type Phase,
	type Player,
	type SeatController,
	type TurnEvent,
	type TurnOutcome,
} from "./types";

export { appendLog, EARTH_GRANT_CR, LOG_CAP };

export const EARTH_INDEX = 0;
export const WORMHOLE_ALPHA_INDEX = 7;
export const BLACK_HOLE_INDEX = 14;
export const WORMHOLE_BETA_INDEX = 21;

export const FUEL_COST_CR = 50;
export const STARTING_CREDITS_CR = 1500;
export const AUTO_PAY_TURN = 3;

export const FUEL_DEBT_CREDITOR_NONE: null = null;

/** The 4 fleet hull classes in livery order (docs/DESIGN-BRIEF.md §4). */
export const FLEET: readonly Readonly<{ hull: HullClass; name: string; livery: string }>[] = [
	{ hull: "vanguard", name: "VANGUARD-1", livery: "#4be1ff" },
	{ hull: "cassini", name: "CASSINI-2", livery: "#ffb84d" },
	{ hull: "helios", name: "HELIOS-3", livery: "#4fe3a5" },
	{ hull: "aegis", name: "AEGIS-4", livery: "#c59bff" },
];

/** Deterministic 2d6 from an injected uniform roller in [0, 1). */
export function rollTwoDice(rng: () => number): DiceRoll {
	return {
		d1: Math.min(6, Math.max(1, Math.floor(rng() * 6) + 1)),
		d2: Math.min(6, Math.max(1, Math.floor(rng() * 6) + 1)),
	};
}

/**
 * Fixed-seed LCG fallback so the pure engine never touches Math.random
 * (view layer injects the live rng). Deck order only matters once draws
 * begin, and those always carry an explicit rng.
 */
function fallbackRng(): () => number {
	let seed = 0x5eed;
	return () => {
		seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
		return seed / 4294967296;
	};
}

function clonePlayers(players: readonly Player[]): Player[] {
	return players.map((p) => ({ ...p }));
}

/**
 * Fuel payment gate shared by auto-pay and the manual fuel decision: burn
 * the fuel when affordable; otherwise escape anyway and report a fee debt
 * (creditorId stays null — fees have no creditor, credits burn on
 * bankruptcy). Returns true when liquidation must open.
 */
function burnFuel(
	player: Player,
	events: TurnEvent[],
	log: string[],
	mode: "auto" | "fuel",
): boolean {
	const affordable = player.credits >= FUEL_COST_CR;
	if (affordable) {
		player.credits -= FUEL_COST_CR;
		events.push({ type: "fuelPaid", amount: FUEL_COST_CR });
		log.push(
			mode === "auto"
				? `Auto fuel burn (turn ${AUTO_PAY_TURN}): -${FUEL_COST_CR} CR`
				: `Fuel burned -${FUEL_COST_CR} CR — ${player.name} free`,
		);
	} else {
		// Documented M2 default: an unaffordable fee opens liquidation with
		// the full cost as debt; the shortfall is raised by selling or
		// mortgaging, or the player declares bankruptcy (credits burned).
		log.push(`Fuel debt — ${player.name} must raise ${FUEL_COST_CR} CR or liquidate`);
	}
	player.inBlackHole = false;
	player.blackHoleTurns = 0;
	events.push({ type: "escape", mode });
	return !affordable;
}

/** A configured seat from the Setup screen (M3; controller/profile M6). */
export interface SeatConfig {
	readonly name: string;
	readonly hull: HullClass;
	readonly livery: string;
	/** Human or AI pilot (defaults to human — pre-M6 seats are unchanged). */
	readonly controller?: SeatController;
	/** AI strategy profile; only read when `controller === "ai"`. */
	readonly aiProfile?: AiProfileId | null;
}

export interface CreateGameOptions {
	/** Seat identities (names/hulls/liveries); missing seats fall back to FLEET. */
	readonly seats?: readonly Partial<SeatConfig>[];
	/** Fast-Pace Modifiers (defaults: all off). */
	readonly modifiers?: Partial<GameModifiers>;
	/** Injected rng for Quick Start dealing (required when quickStart is on). */
	readonly rng?: () => number;
}

const DEFAULT_MODIFIERS: GameModifiers = {
	quickStart: false,
	turnLimit: false,
	hostileTakeover: false,
};

/**
 * Initializes 2–4 players at Earth (Space 0) with starting credits, the
 * interstellar decks, and the chosen Fast-Pace Modifiers (M3).
 */
export function createGame(playerCount: number, options: CreateGameOptions = {}): GameState {
	if (playerCount !== 2 && playerCount !== 3 && playerCount !== 4) {
		throw new RangeError(`Player count must be 2, 3, or 4 (got ${playerCount})`);
	}
	const modifiers: GameModifiers = { ...DEFAULT_MODIFIERS, ...options.modifiers };
	if (modifiers.quickStart && !options.rng) {
		throw new Error("Quick Start dealing requires an injected rng");
	}
	const players: Player[] = FLEET.map((seat, id) => {
		const custom = options.seats?.[id];
		const active = id < playerCount;
		return {
			id,
			name: active ? custom?.name?.trim() || seat.name : seat.name,
			hull: active ? (custom?.hull ?? seat.hull) : seat.hull,
			livery: active ? (custom?.livery ?? seat.livery) : seat.livery,
			pos: EARTH_INDEX,
			credits: STARTING_CREDITS_CR,
			inBlackHole: false,
			blackHoleTurns: 0,
			bankrupt: false,
			escapeThrusters: 0,
			// M6 seat control: unset fields default to a human commander;
			// aiProfile is non-null only for AI seats (cross-field rule).
			controller: (active ? custom?.controller : undefined) ?? "human",
			aiProfile:
				active && custom?.controller === "ai" ? (custom.aiProfile ?? "conservative") : null,
		};
	}).slice(0, playerCount);
	const base: GameState = {
		players,
		currentPlayerIndex: 0,
		phase: "rolling",
		lastRoll: null,
		round: 1,
		log: [`Mission start — ${players.length} commanders docked.`],
		ownership: {},
		debt: null,
		creditorId: null,
		winnerId: null,
		victoryReason: null,
		decks: createDecks(options.rng ?? fallbackRng()),
		modifiers,
		pendingCard: null,
		auction: null,
	};
	const activeMods = Object.entries(modifiers)
		.filter(([, on]) => on)
		.map(([key]) => key);
	const withMods =
		activeMods.length > 0
			? {
					...base,
					log: appendLog(base.log, `Fast-Pace modifiers online: ${activeMods.join(" · ")}`),
				}
			: base;
	return modifiers.quickStart && options.rng ? quickStartDeal(withMods, options.rng) : withMods;
}

interface AdvanceResult {
	readonly pos: number;
	readonly granted: boolean;
}

/** Moves a player `steps` clockwise; grants the Earth Mission Grant on pass-or-land on 0. */
function advance(player: Player, steps: number): AdvanceResult {
	const target = player.pos + steps;
	const pos = target % BOARD_LENGTH;
	const granted = target >= BOARD_LENGTH; // passed or landed on Earth
	player.pos = pos;
	return { pos, granted };
}

function grantEarth(
	player: Player,
	events: TurnEvent[],
	via: "pass" | "land" | "warp",
	log: string[],
): void {
	player.credits += EARTH_GRANT_CR;
	events.push({ type: "earthGrant", amount: EARTH_GRANT_CR, via });
	log.push(`Earth Flyby: +${EARTH_GRANT_CR} CR → ${player.name}`);
}

/**
 * Rolls resolution for the active player: normal movement, wormhole warps,
 * Earth grants, Black Hole capture, and trapped-turn escape handling.
 * State settles synchronously; `events` drive view-layer choreography.
 */
export function rollDiceAndMove(state: GameState, roll: DiceRoll): TurnOutcome {
	if (state.phase === "awaitingBlackHoleChoice") {
		throw new Error("Cannot roll while awaiting a Black Hole escape decision");
	}
	const players = clonePlayers(state.players);
	const player = players[state.currentPlayerIndex];
	if (!player) {
		throw new Error("Game has no players");
	}
	const log: string[] = [...state.log];
	const events: TurnEvent[] = [];
	let phase: Phase = "rolling";
	let debt: number | null = null;
	const total = roll.d1 + roll.d2;
	const doubles = roll.d1 === roll.d2;
	const from = player.pos;

	if (player.inBlackHole) {
		if (doubles) {
			player.inBlackHole = false;
			player.blackHoleTurns = 0;
			events.push({ type: "escape", mode: "doubles" });
			log.push(`Doubles ignition — ${player.name} escapes`);
			const moved = advance(player, total);
			events.push({ type: "moved", from, to: moved.pos });
			if (moved.granted) {
				grantEarth(player, events, "pass", log);
			}
		} else if (player.blackHoleTurns >= AUTO_PAY_TURN - 1) {
			if (burnFuel(player, events, log, "auto")) {
				debt = FUEL_COST_CR;
				phase = "awaitingLiquidation";
			}
			const moved = advance(player, total);
			events.push({ type: "moved", from, to: moved.pos });
		} else {
			player.blackHoleTurns += 1;
			phase = "awaitingBlackHoleChoice";
			events.push({ type: "choiceRequired" });
			log.push(`Event Horizon — burn ${FUEL_COST_CR} CR fuel or hold`);
		}
	} else {
		const moved = advance(player, total);
		events.push({ type: "moved", from, to: moved.pos });
		if (moved.granted) {
			grantEarth(player, events, moved.pos === EARTH_INDEX ? "land" : "pass", log);
		}
		const landed = getSpace(moved.pos);
		if (landed.kind === "wormhole") {
			// Warp +14 clockwise with the same pass-or-land Earth logic.
			// Never chain: the destination portal is not re-triggered.
			const warped = advance(player, 14);
			events.push({ type: "warp", from: moved.pos, to: warped.pos });
			if (warped.granted) {
				grantEarth(player, events, "warp", log);
			}
			log.push(`${player.name} warped via ${landed.name} → ${String(warped.pos).padStart(2, "0")}`);
		} else if (landed.kind === "blackhole") {
			player.inBlackHole = true;
			player.blackHoleTurns = 0;
			events.push({ type: "capture", at: moved.pos });
			log.push(`Event Horizon lock — ${player.name} trapped`);
		}
	}

	return {
		state: {
			players,
			currentPlayerIndex: state.currentPlayerIndex,
			phase,
			lastRoll: roll,
			round: state.round,
			log: appendLog(
				log,
				`${player.name} rolls ${roll.d1}+${roll.d2} → Sector ${String(player.pos).padStart(2, "0")}`,
			),
			ownership: state.ownership,
			debt: phase === "awaitingLiquidation" ? debt : state.debt,
			creditorId: phase === "awaitingLiquidation" ? null : state.creditorId,
			winnerId: state.winnerId,
			victoryReason: state.victoryReason,
			decks: state.decks,
			modifiers: state.modifiers,
			pendingCard: state.pendingCard,
			auction: null,
		},
		events,
	};
}

/**
 * Resolves a trapped player's escape decision.
 *  - 'fuel': burn 50 CR, escape, and move by the pending (non-doubles) roll.
 *  - 'thruster': spend one kept Escape Thrusters card — free escape that
 *    also moves by the pending roll (M3).
 *  - 'hold': remain trapped in the Event Horizon until the next turn.
 */
export function resolveBlackHole(
	state: GameState,
	action: "fuel" | "thruster" | "hold",
): TurnOutcome {
	if (state.phase !== "awaitingBlackHoleChoice") {
		throw new Error("resolveBlackHole called outside an escape decision");
	}
	const players = clonePlayers(state.players);
	const player = players[state.currentPlayerIndex];
	if (!player) {
		throw new Error("Game has no players");
	}
	const log: string[] = [...state.log];
	const events: TurnEvent[] = [];
	const from = player.pos;
	let phase: Phase = "rolling";
	let debt: number | null = null;

	if (action === "fuel") {
		if (burnFuel(player, events, log, "fuel")) {
			debt = FUEL_COST_CR;
			phase = "awaitingLiquidation";
		}
		const roll = state.lastRoll;
		const steps = roll ? roll.d1 + roll.d2 : 0;
		const moved = advance(player, steps);
		events.push({ type: "moved", from, to: moved.pos });
	} else if (action === "thruster") {
		if (player.escapeThrusters <= 0) {
			throw new Error("resolveBlackHole: no Escape Thrusters held");
		}
		player.escapeThrusters -= 1;
		player.inBlackHole = false;
		player.blackHoleTurns = 0;
		events.push({ type: "escape", mode: "thruster" });
		log.push(`Escape Thrusters fired — ${player.name} breaks the horizon free`);
		const roll = state.lastRoll;
		const steps = roll ? roll.d1 + roll.d2 : 0;
		const moved = advance(player, steps);
		events.push({ type: "moved", from, to: moved.pos });
	} else {
		log.push(`${player.name} holds orbit`);
	}

	return {
		state: {
			players,
			currentPlayerIndex: state.currentPlayerIndex,
			phase,
			lastRoll: state.lastRoll,
			round: state.round,
			log,
			ownership: state.ownership,
			debt: phase === "awaitingLiquidation" ? debt : null,
			creditorId: null,
			winnerId: state.winnerId,
			victoryReason: state.victoryReason,
			decks: state.decks,
			modifiers: state.modifiers,
			pendingCard: state.pendingCard,
			auction: null,
		},
		events,
	};
}

/**
 * Advances the turn across *active* players (bankrupt commanders are skipped)
 * and bumps the round counter when the handoff passes seat 0. Under the
 * Turn Limit modifier, completing round 20 ends the match on net worth.
 */
export function endTurn(state: GameState): GameState {
	if (state.phase !== "rolling") {
		throw new Error(`endTurn called outside the rolling phase (phase: ${state.phase})`);
	}
	const count = state.players.length;
	const current = state.currentPlayerIndex;
	let nextIndex = -1;
	for (let offset = 1; offset < count; offset += 1) {
		const candidate = (current + offset) % count;
		if (!state.players[candidate]?.bankrupt) {
			nextIndex = candidate;
			break;
		}
	}
	if (nextIndex < 0) {
		throw new Error("endTurn called with no active players");
	}
	const wrapped = nextIndex < current;
	// Turn Limit: the decision fires when round 20 would complete (M3).
	if (wrapped && state.modifiers.turnLimit && state.round >= TURN_LIMIT_ROUNDS) {
		const decided = evaluateTurnLimit(state);
		if (decided) return decided;
	}
	const next = state.players[nextIndex];
	const log =
		wrapped && next
			? appendLog(state.log, `Round ${state.round + 1} — ${next.name} assumes command`)
			: state.log;
	return {
		...state,
		players: state.players,
		currentPlayerIndex: nextIndex,
		phase: "rolling",
		round: wrapped ? state.round + 1 : state.round,
		lastRoll: null,
		log,
	};
}
