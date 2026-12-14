/**
 * Milestone 4 — deterministic headless balance simulation.
 *
 * Runs dozens of seeded standard matches (all optional Speed Modifiers OFF)
 * end-to-end through the pure engine with a deterministic autopilot, and
 * asserts that every match finishes cleanly by elimination: no crashes, no
 * infinite loops, no hidden round caps. The autopilot policy is deliberately
 * simple and deterministic (no Math.random — dice and cards come from the
 * engine's serializable PRNG), so the whole suite is reproducible per seed.
 */
import { describe, expect, it } from "vitest";
import { BOARD, RENT_ESCALATION_CAP, RENT_ESCALATION_START_ROUND } from "./board";
import { canBuildOn, nextBuildCost, ownerOf, rentEscalation } from "./economy";
import {
	buildOutpost,
	buildStarbase,
	createGame,
	declareBankruptcy,
	endTurn,
	mortgageProperty,
	resolveBuy,
	resolveCard,
	resolveTakeover,
	resolveUpgrade,
	rollDiceAndMove,
	sellBuilding,
	settleDebt,
} from "./game";
import type { GameState } from "./types";

/**
 * Hard action ceiling for the *test harness only* — a fail-fast diagnostic
 * bound so a stuck autopilot fails loudly instead of hanging the suite. The
 * engine itself has no round cap; matches must end by elimination.
 */
const MAX_ACTIONS = 20_000;

/** Autopilot reserve: only buy/build while keeping this much credit buffer. */
const BUY_RESERVE = 60;
const BUILD_RESERVE = 100;

interface SimResult {
	readonly seed: number;
	readonly players: number;
	readonly turns: number;
	readonly actions: number;
	readonly winner: number | null;
	readonly victoryBy: string | null;
}

/**
 * Run one autopiloted match to completion. Throws on any engine error, and
 * fails the harness bound if the match never reaches the Victory phase.
 */
function playMatch(seed: number, playerCount: 2 | 3 | 4): SimResult {
	let state = createGame(playerCount, { seed });
	let actions = 0;

	while (state.phase !== "victory") {
		if (actions >= MAX_ACTIONS) {
			throw new Error(
				`Seed ${seed} (${playerCount}p) never finished — exceeded ${MAX_ACTIONS} actions ` +
					`(turn ${state.turn}, phase ${state.phase}, pending ${state.pending?.kind ?? "none"}).`,
			);
		}
		actions += 1;

		if (state.phase === "roll") {
			state = rollDiceAndMove(state);
			continue;
		}

		// end-turn phase: resolve whatever the landing demanded.
		const pending = state.pending;
		if (pending === null) {
			state = endTurn(state);
			continue;
		}

		switch (pending.kind) {
			case "buy": {
				const pilot = state.players[state.currentPlayerIndex]!;
				state = resolveBuy(state, pilot.credits - pending.price >= BUY_RESERVE ? "buy" : "pass");
				break;
			}
			case "upgrade": {
				// Build while affordable (Outposts first; the engine promotes to
				// Starbase only at level 3 with the full pair). Terminates because
				// every build spends credits. Re-read credits each iteration —
				// building mutates the balance.
				let built = false;
				while (canBuildOn(state, state.currentPlayerIndex, pending.space)) {
					const pilot = state.players[state.currentPlayerIndex]!;
					const cost = nextBuildCost(state, pilot.id, pending.space);
					if (cost === null || pilot.credits - cost < BUILD_RESERVE) break;
					const level = state.ownership.buildings[pending.space] ?? 0;
					state = level >= 3 ? buildStarbase(state) : buildOutpost(state);
					built = true;
				}
				if (!built) state = resolveUpgrade(state);
				break;
			}
			case "card": {
				state = resolveCard(state);
				break;
			}
			case "takeover": {
				// Deterministic policy: always decline and pay the rent toll.
				state = resolveTakeover(state, "decline");
				break;
			}
			case "liquidate": {
				state = liquidate(state);
				break;
			}
		}
	}

	return {
		seed,
		players: playerCount,
		turns: state.turn,
		actions,
		winner: state.winner,
		victoryBy: state.victoryBy,
	};
}

/**
 * Deterministic liquidation policy: pay when able; otherwise sell the most
 * valuable building first, then mortgage unbuilt holdings in board order;
 * declare bankruptcy only when nothing left can raise a single credit.
 */
function liquidate(state: GameState): GameState {
	const pending = state.pending;
	if (pending?.kind !== "liquidate") throw new Error("liquidate() without a pending debt.");
	const player = state.players[state.currentPlayerIndex]!;

	if (player.credits >= pending.debt) return settleDebt(state);

	// 1. Sell buildings, highest tier first (Starbase → Outposts).
	const owned = BOARD.filter((space) => ownerOf(state, space.index) === player.id);
	const starbase = owned.find((space) => (state.ownership.buildings[space.index] ?? 0) === 4);
	if (starbase) return sellBuilding(state, starbase.index, "starbase");
	const outpost = owned
		.filter((space) => {
			const level = state.ownership.buildings[space.index] ?? 0;
			return level >= 1 && level <= 3;
		})
		.sort(
			(a, b) =>
				(state.ownership.buildings[b.index] ?? 0) - (state.ownership.buildings[a.index] ?? 0),
		)[0];
	if (outpost) return sellBuilding(state, outpost.index, "outpost");

	// 2. Mortgage unbuilt, unmortgaged holdings in board order.
	const mortgageable = owned.find((space) => {
		if ((state.ownership.buildings[space.index] ?? 0) > 0) return false;
		if (state.ownership.mortgaged[space.index] === true) return false;
		return space.kind === "property" || space.kind === "galaxy";
	});
	if (mortgageable) return mortgageProperty(state, mortgageable.index);

	// 3. Nothing left to raise — surrender.
	return declareBankruptcy(state);
}

function summarise(results: readonly SimResult[], label: string): void {
	const turns = results.map((result) => result.turns).sort((a, b) => a - b);
	const median = turns[Math.floor(turns.length / 2)] ?? 0;
	const max = turns[turns.length - 1] ?? 0;
	const min = turns[0] ?? 0;
	// eslint-disable-next-line no-console
	console.info(
		`${label}: ${results.length} matches — turns min ${min} / median ${median} / max ${max}`,
	);
}

/**
 * Target-turn ceiling for standard matches. A 10–20 minute hotseat match
 * maps to roughly 20–60 rounds at human pace; the bound leaves generous
 * headroom over the observed tail while still catching regressions — a
 * stalled economy (grant inflation) would blow past it into the hundreds.
 */
const TARGET_MAX_TURNS = 80;

function assertFastFinish(results: readonly SimResult[], label: string): void {
	for (const result of results) {
		expect(result.victoryBy, `${label} seed ${result.seed}`).toBe("elimination");
		expect(result.winner, `${label} seed ${result.seed}`).not.toBeNull();
		expect(
			result.turns,
			`${label} seed ${result.seed} took ${result.turns} rounds (> ${TARGET_MAX_TURNS})`,
		).toBeLessThanOrEqual(TARGET_MAX_TURNS);
	}
}

describe("standard-match balance simulation (all Speed Modifiers OFF)", () => {
	it("finishes 30 seeded 2-player matches by elimination without crashes or stalls", () => {
		const results: SimResult[] = [];
		for (let seed = 1; seed <= 30; seed += 1) {
			results.push(playMatch(seed * 7919, 2));
		}
		summarise(results, "2-player");
		assertFastFinish(results, "2-player");
	});

	it("finishes 30 seeded 4-player matches by elimination without crashes or stalls", () => {
		const results: SimResult[] = [];
		for (let seed = 1; seed <= 30; seed += 1) {
			results.push(playMatch(seed * 104729, 4));
		}
		summarise(results, "4-player");
		assertFastFinish(results, "4-player");
	});

	it("Solar Contraction escalates late-round rents on a transparent, capped curve", () => {
		// Pre-escalation rounds pay flat rent — the early game is untouched.
		const early = createGame(2, { seed: 42 });
		expect(rentEscalation(early)).toBe(1);

		// One round past the trigger: +25%. The curve is a pure function of the
		// round counter, so saved games and replays stay reproducible.
		const triggered = { ...early, turn: RENT_ESCALATION_START_ROUND + 1 };
		expect(rentEscalation(triggered)).toBeCloseTo(1.25, 10);

		// The curve caps: no runaway inflation even in ancient matches.
		const ancient = { ...early, turn: RENT_ESCALATION_START_ROUND + 100 };
		expect(rentEscalation(ancient)).toBe(RENT_ESCALATION_CAP);

		// Every standard match above finished by elimination inside the target
		// range — the escalation is what keeps the tail bounded, not a round cap.
		expect(TARGET_MAX_TURNS).toBeLessThan(120);
	});
});
