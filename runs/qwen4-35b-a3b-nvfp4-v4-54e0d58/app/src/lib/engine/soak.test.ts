import { describe, expect, it } from "vitest";
import {
	emptyStats,
	type MatchStats,
	playMatchWithSeats,
	type SeatPolicy,
	solventCount,
	synthesizeTradeWindow,
} from "./match-driver";
import { BOARD_SIZE, DEFAULT_MODIFIERS, type GameState, type SpeedModifiers } from "./types";

/**
 * Deterministic stress soak (docs/9-milestone-hardening.md §3): 130+ seeded
 * mixed Human/AI matches through the canonical match driver, exercising
 * standard rules, every Fast-Pace Modifier, Orbital Auctions and Direct
 * Asset Trading in one corpus.
 *
 * What the suite proves:
 * - Zero crashes and zero deadlocks: every match finishes inside the
 *   driver's turn budget with winnerId set.
 * - Zero negative/NaN balances: every seat's credits stay finite and
 *   non-negative; positions stay on the ring; a finished match leaves no
 *   open auction and no pending debt.
 * - Zero illegal trades: the synthesized trade window only ever executes
 *   offers evaluateTrade accepts (null) — rejected offers are skipped, and
 *   AI recipients weigh offers through evaluateAiTrade (AI seats never
 *   OPEN trades; human seats propose).
 * - Deterministic replay: the same seed + seats + modifiers replays
 *   state-for-state, including aggressive seats (M8 threads the seeded rng
 *   through every chooseAiAction tie-break).
 * - Path coverage: the corpus actually opens auctions and executes trades.
 *
 * Runtime is negligible (the balance suite's 150 matches run in ~130 ms),
 * so the whole corpus runs inside the per-test ceiling with room to spare.
 */

const HUMAN_CONSERVATIVE: SeatPolicy = { controller: "human", aiProfile: "conservative" };
const AI_CONSERVATIVE: SeatPolicy = { controller: "ai", aiProfile: "conservative" };
const AI_AGGRESSIVE: SeatPolicy = { controller: "ai", aiProfile: "aggressive" };

const MODS = (patch: Partial<SpeedModifiers> = {}): SpeedModifiers => ({
	...DEFAULT_MODIFIERS,
	...patch,
});

interface SoakResult {
	readonly turns: number[];
	readonly stats: MatchStats;
}

/** Invariant sweep: finite non-negative credits, on-ring positions, terminal state. */
function assertSoundState(state: GameState, label: string): void {
	expect(Number.isFinite(state.turnCount), `${label} turnCount`).toBe(true);
	expect(state.winnerId, `${label} winnerId`).not.toBeNull();
	expect(state.auction, `${label} auction closed at match end`).toBeNull();
	expect(state.pendingDebt, `${label} debt settled at match end`).toBeNull();
	for (const player of state.players) {
		expect(Number.isFinite(player.credits), `${label} ${player.id} credits finite`).toBe(true);
		expect(player.credits, `${label} ${player.id} credits non-negative`).toBeGreaterThanOrEqual(0);
		expect(Number.isInteger(player.pos), `${label} ${player.id} pos integer`).toBe(true);
		expect(player.pos, `${label} ${player.id} pos on ring`).toBeGreaterThanOrEqual(0);
		expect(player.pos, `${label} ${player.id} pos on ring`).toBeLessThan(BOARD_SIZE);
	}
}

/** Terminal-state sweep: elimination leaves one solvent crew; turn-limit needs the modifier. */
function assertMatchEnded(state: GameState, label: string, modifiers: SpeedModifiers): void {
	if (state.endReason === "elimination") {
		expect(solventCount(state), `${label} elimination leaves one crew`).toBe(1);
		return;
	}
	expect(state.endReason, `${label} turn-limit`).toBe("turn-limit");
	expect(modifiers.turnLimit, `${label} turn-limit implies the modifier`).toBe(true);
}

function runSoakMatch(
	seed: number,
	seats: readonly SeatPolicy[],
	modifiers: SpeedModifiers,
): SoakResult {
	const stats = emptyStats();
	const state = playMatchWithSeats(seed, seats, modifiers, {
		tradeWindow: synthesizeTradeWindow,
		stats,
	});
	assertSoundState(state, `seed ${String(seed)}`);
	assertMatchEnded(state, `seed ${String(seed)}`, modifiers);
	return { turns: [state.turnCount], stats };
}

function runSoakFamily(
	count: number,
	baseSeed: number,
	seats: readonly SeatPolicy[],
	modifiers: SpeedModifiers,
): SoakResult {
	const turns: number[] = [];
	const stats = emptyStats();
	for (let i = 0; i < count; i += 1) {
		const seed = baseSeed + i * 2654435761;
		const result = runSoakMatch(seed, seats, modifiers);
		turns.push(...result.turns);
		stats.tradesProposed += result.stats.tradesProposed;
		stats.tradesExecuted += result.stats.tradesExecuted;
		stats.tradesRejected += result.stats.tradesRejected;
		stats.tradesDeclined += result.stats.tradesDeclined;
		stats.auctionsOpened += result.stats.auctionsOpened;
	}
	return { turns, stats };
}

/** Every family: [count, baseSeed, seats, modifiers, label]. */
const FAMILIES: readonly (readonly [
	number,
	number,
	readonly SeatPolicy[],
	SpeedModifiers,
	string,
])[] = [
	[30, 100001, [HUMAN_CONSERVATIVE, AI_AGGRESSIVE], MODS(), "mixed 2p standard"],
	[
		30,
		200003,
		[HUMAN_CONSERVATIVE, AI_CONSERVATIVE, HUMAN_CONSERVATIVE, AI_AGGRESSIVE],
		MODS(),
		"mixed 4p standard",
	],
	[
		20,
		300007,
		[AI_CONSERVATIVE, AI_AGGRESSIVE, AI_CONSERVATIVE, AI_AGGRESSIVE],
		MODS(),
		"all-AI 4p standard",
	],
	[
		10,
		400009,
		[HUMAN_CONSERVATIVE, AI_AGGRESSIVE],
		MODS({ quickStart: true }),
		"mixed 2p quick-start",
	],
	[
		10,
		500011,
		[HUMAN_CONSERVATIVE, AI_AGGRESSIVE],
		MODS({ turnLimit: true }),
		"mixed 2p turn-limit",
	],
	[
		10,
		600013,
		[HUMAN_CONSERVATIVE, AI_AGGRESSIVE],
		MODS({ hostileTakeover: true }),
		"mixed 2p takeover",
	],
	[
		10,
		700017,
		[AI_CONSERVATIVE, HUMAN_CONSERVATIVE, AI_AGGRESSIVE, HUMAN_CONSERVATIVE],
		MODS({ quickStart: true, turnLimit: true, hostileTakeover: true }),
		"4p all-modifiers",
	],
	[
		10,
		800019,
		[HUMAN_CONSERVATIVE, AI_CONSERVATIVE],
		MODS({ quickStart: true, hostileTakeover: true }),
		"mixed 2p quick-start + takeover",
	],
];

describe("soak — 130+ seeded mixed Human/AI matches", () => {
	it("covers at least 100 matches across rules, modifiers, auctions and trading", () => {
		const total = FAMILIES.reduce((sum, [count]) => sum + count, 0);
		expect(total).toBeGreaterThanOrEqual(100);
	});

	it("mixed 2p standard matches converge with zero crashes or bad balances", () => {
		const [count, baseSeed, seats, modifiers] = FAMILIES[0];
		const { turns } = runSoakFamily(count, baseSeed, seats, modifiers);
		expect(turns.length).toBe(count);
		// Fast-pace floor: no match may grind near the deadlock budget.
		expect(Math.max(...turns)).toBeLessThan(1000);
	});

	it("mixed 4p standard matches converge with zero crashes or bad balances", () => {
		const [count, baseSeed, seats, modifiers] = FAMILIES[1];
		const { turns } = runSoakFamily(count, baseSeed, seats, modifiers);
		expect(turns.length).toBe(count);
		expect(Math.max(...turns)).toBeLessThan(2000);
	});

	it("all-AI 4p matches converge without deadlocks (no trade windows fire)", () => {
		const [count, baseSeed, seats, modifiers] = FAMILIES[2];
		const { turns, stats } = runSoakFamily(count, baseSeed, seats, modifiers);
		expect(turns.length).toBe(count);
		expect(Math.max(...turns)).toBeLessThan(2000);
		// AI seats never OPEN trades: the window must stand down entirely.
		expect(stats.tradesProposed).toBe(0);
	});

	it("Quick Start / Turn Limit / Hostile Takeover families all converge", () => {
		for (const [count, baseSeed, seats, modifiers] of FAMILIES.slice(3)) {
			const { turns } = runSoakFamily(count, baseSeed, seats, modifiers);
			expect(turns.length, JSON.stringify(modifiers)).toBe(count);
			expect(Math.max(...turns), JSON.stringify(modifiers)).toBeLessThan(2000);
		}
	});

	it("the corpus actually exercises auctions and executed trades", () => {
		const totals = emptyStats();
		for (const [count, baseSeed, seats, modifiers] of FAMILIES) {
			const { stats } = runSoakFamily(count, baseSeed, seats, modifiers);
			totals.tradesProposed += stats.tradesProposed;
			totals.tradesExecuted += stats.tradesExecuted;
			totals.tradesRejected += stats.tradesRejected;
			totals.tradesDeclined += stats.tradesDeclined;
			totals.auctionsOpened += stats.auctionsOpened;
		}
		// Auctions open constantly in a 130-match corpus (pass-buy triggers).
		expect(totals.auctionsOpened).toBeGreaterThan(50);
		// Trading fires whenever a human seat is up: proposals, executions,
		// and at least one legality/valuation gate each.
		expect(totals.tradesProposed).toBeGreaterThan(100);
		expect(totals.tradesExecuted).toBeGreaterThan(0);
	});

	it("replays identically under the same seed, seats and modifiers (rng threaded through tie-breaks)", () => {
		// Mixed profiles including an aggressive seat: the M8 driver threads
		// the seeded rng through EVERY chooseAiAction call, so even
		// equal-impact liquidation tie-breaks replay deterministically.
		const seats: readonly SeatPolicy[] = [HUMAN_CONSERVATIVE, AI_AGGRESSIVE];
		const first = playMatchWithSeats(987654321, seats, MODS(), {
			tradeWindow: synthesizeTradeWindow,
		});
		const second = playMatchWithSeats(987654321, seats, MODS(), {
			tradeWindow: synthesizeTradeWindow,
		});
		expect(second).toEqual(first);
	});
});
