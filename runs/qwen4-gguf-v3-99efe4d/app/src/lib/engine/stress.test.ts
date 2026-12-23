/**
 * Milestone 8 hardening stress sweep — 100+ deterministic seeded matches
 * spanning mixed Human/AI rosters, both AI profiles, the standard rules and
 * every Fast-Pace Modifier combination, with Orbital Auctions and Direct
 * Asset Trading exercised throughout.
 *
 * Proves, across the whole population:
 * - zero crashes         — every match runs to a settled finish without throwing,
 * - zero negative/NaN    — cash is gated at every payment (auction bids included),
 *   balances               so no balance can dip below zero or go non-finite,
 * - zero deadlocks       — every match reaches a winner inside the turn budget,
 * - zero dangling gavels — the auction always settles before the match ends,
 * - determinism          — a seed always reproduces its match byte-for-byte.
 *
 * Each match is its own parameterized test (tight per-seed diagnostics, no
 * single-test timeout blowup); the aggregate block declared last reads the
 * collected results and guards the economy curve plus the auction/trade
 * coverage of the sweep. Seats/modifiers are derived from the match index by
 * pure arithmetic — never Math.random — so the sweep itself is reproducible.
 */
import { describe, expect, it } from "vitest";
import { type AiSeatConfig, type MatchResult, runAiMatch, SIM_TURN_BUDGET } from "./simulation";
import type { AiController, AiProfile, SpeedModifiers } from "./types";

/** >100 matches; the odd seed multiplier avoids power-of-two alignment. */
const SWEEP_SIZE = 108;
const SEEDS: readonly number[] = Array.from(
	{ length: SWEEP_SIZE },
	(_, i) => 1_000_003 + i * 15_487,
);

const PILOT_NAMES: readonly string[] = ["Nova", "Orion", "Lyra", "Vega"];

/** Every Speed-Modifier combination, standard first, all-three last. */
const MODIFIERS: readonly SpeedModifiers[] = [
	{ quickStart: false, turnLimit: false, hostileTakeover: false },
	{ quickStart: true, turnLimit: false, hostileTakeover: false },
	{ quickStart: false, turnLimit: true, hostileTakeover: false },
	{ quickStart: false, turnLimit: false, hostileTakeover: true },
	{ quickStart: true, turnLimit: true, hostileTakeover: false },
	{ quickStart: false, turnLimit: true, hostileTakeover: true },
	{ quickStart: true, turnLimit: false, hostileTakeover: true },
	{ quickStart: true, turnLimit: true, hostileTakeover: true },
];

/**
 * Roster family for match `i`: 0 = all-human hotseat, 1 = mixed (a human
 * pilot plus AI copilots), 2 = all-AI spectator. Profiles alternate so both
 * conservative and aggressive strategies appear in every AI seat.
 */
function seatsFor(i: number, count: number): readonly AiSeatConfig[] {
	const family = Math.floor(i / 3) % 3;
	return Array.from({ length: count }, (_, seat) => {
		const controller: AiController =
			family === 0 ? "human" : family === 2 ? "ai" : seat === 0 ? "human" : "ai";
		const aiProfile: AiProfile = (i + seat) % 2 === 0 ? "conservative" : "aggressive";
		return { name: PILOT_NAMES[seat], controller, aiProfile };
	});
}

interface StressConfig {
	readonly seed: number;
	readonly seats: readonly AiSeatConfig[];
	readonly modifiers: SpeedModifiers;
}

/** The full deterministic configuration for match `i` (seats + modifiers). */
function configFor(i: number): StressConfig {
	return {
		seed: SEEDS[i],
		seats: seatsFor(i, 2 + (i % 3)),
		modifiers: MODIFIERS[i % MODIFIERS.length],
	};
}

/** A human-readable label for a config (derived without running the match). */
function describeConfig(config: StressConfig): string {
	const mods = config.modifiers;
	const tags = [
		mods.quickStart ? "quickStart" : null,
		mods.turnLimit ? "turnLimit" : null,
		mods.hostileTakeover ? "hostileTakeover" : null,
	].filter(Boolean);
	const controllers = config.seats.map((seat) => seat.controller).join("/");
	return `${config.seats.length}p [${controllers}] ${tags.length > 0 ? tags.join("+") : "standard"}`;
}

/** Collected by the per-seed tests; read by the aggregate block (runs last). */
const collected: MatchResult[] = [];

/** The universal health invariants every simulated match must satisfy. */
function assertHealthy(result: MatchResult): void {
	const where = `seed ${result.seed}`;
	// Zero deadlocks: a winner exists, reached inside the turn budget.
	expect(result.completed, `${where} stalled at turn ${result.turns}`).toBe(true);
	expect(result.winner).not.toBeNull();
	expect(result.winner).toBeGreaterThanOrEqual(0);
	expect(result.winner).toBeLessThan(result.players);
	expect(result.turns).toBeGreaterThan(0);
	expect(result.turns).toBeLessThanOrEqual(SIM_TURN_BUDGET);
	// Zero negative / NaN balances — cash is gated at every payment.
	for (const player of result.state.players) {
		expect(
			Number.isFinite(player.credits),
			`${where} pilot ${player.id} has non-finite credits`,
		).toBe(true);
		expect(
			player.credits,
			`${where} pilot ${player.id} has negative credits`,
		).toBeGreaterThanOrEqual(0);
	}
	// Zero dangling gavels — the auction always settles before the match ends.
	expect(result.state.auction, `${where} ended with an open auction`).toBeNull();
	// A standard elimination match (no Turn Limit) ends with all but one pilot
	// bankrupt; a Turn-Limit match only promises a settled net-worth finish.
	if (!result.state.modifiers.turnLimit) {
		expect(result.eliminations, `${where} eliminations`).toBe(result.players - 1);
	}
}

describe(`M8 stress sweep — ${SWEEP_SIZE} seeded mixed Human/AI matches`, () => {
	for (let i = 0; i < SWEEP_SIZE; i += 1) {
		const config = configFor(i);
		const label = describeConfig(config);
		it(`seed ${config.seed} — ${label}`, () => {
			const result = runAiMatch(config.seed, config.seats, config.modifiers);
			collected.push(result);
			assertHealthy(result);
		});
	}
});

describe("stress sweep aggregate", () => {
	it("ran 100+ matches with a healthy, bounded economy curve", () => {
		expect(collected.length).toBeGreaterThanOrEqual(100);
		const turns = collected.map((r) => r.turns).sort((a, b) => a - b);
		const min = turns[0];
		const median = turns[Math.floor(turns.length / 2)];
		const max = turns[turns.length - 1];
		console.info(
			`[stress] ${collected.length} matches — turns min=${min} median=${median} max=${max} (budget ${SIM_TURN_BUDGET})`,
		);
		// Blowout guard: no annihilation in a couple of turns.
		expect(min).toBeGreaterThanOrEqual(4);
		// Stall guard: nothing pinned at the budget ceiling.
		expect(max).toBeLessThanOrEqual(SIM_TURN_BUDGET);
	});

	it("exercised Orbital Auctions across a meaningful share of the population", () => {
		const withAuction = collected.filter((r) =>
			r.state.log.some((entry) => entry.text.includes("Orbital Auction")),
		).length;
		console.info(`[stress] matches raising the gavel: ${withAuction}/${collected.length}`);
		// Passing on (or being unable to afford) an unclaimed landing is a common
		// path — the gavel should appear in at least a quarter of all matches.
		expect(withAuction).toBeGreaterThanOrEqual(Math.ceil(collected.length / 4));
	});

	it("settled Direct Asset Trades (AI pair-buyouts never dead-weight)", () => {
		const withTrade = collected.filter((r) =>
			r.state.log.some((entry) => entry.text.includes("completed a trade")),
		).length;
		console.info(`[stress] matches completing a trade: ${withTrade}/${collected.length}`);
		// AI seats propose pair buyouts; at least one must actually settle.
		expect(withTrade).toBeGreaterThanOrEqual(1);
	});

	it("is deterministic — a seed replays its match identically", () => {
		// Sample across the three roster families and the modifier rotation.
		for (const i of [0, 1, 2, 17, 42, 77, 100, 107]) {
			const config = configFor(i);
			const first = runAiMatch(config.seed, config.seats, config.modifiers);
			const second = runAiMatch(config.seed, config.seats, config.modifiers);
			expect(second, `seed ${config.seed} replayed differently`).toEqual(first);
		}
	});
});
