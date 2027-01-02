/**
 * M6 AI balance & simulation pass (docs/7-milestone-ai-opponents.md §5).
 *
 * Deterministic headless matches driven by the pure AI policy
 * (`chooseAiAction` + `applyAiAction`) with the same settle parity the view
 * layer uses. Proves All-AI spectator matches and Human-vs-AI mixed matches
 * finish cleanly by elimination: zero crashes, zero stalls, zero hidden caps,
 * no negative-balance leaks, and full determinism under a seeded roller.
 *
 * The human seat plays the deliberately simple M4 balance-test policy (buy
 * with a reserve buffer, build when comfortable, liquidate structures →
 * mortgage → bankruptcy) so the numbers measure the economy against the AI,
 * not superhuman play.
 */
import { describe, expect, it } from "vitest";
import { applyAiAction, chooseAiAction } from "./ai";
import { dropOut } from "./auction";
import { getSpace } from "./board";
import { commitPendingCard, drawPendingCard } from "./cards";
import {
	build,
	buy,
	declineTakeover,
	pass,
	pendingAction,
	resolveLanding,
	skipUpgrade,
	upgradeOptions,
} from "./economy";
import { declareBankruptcy, mortgageProperty, sellStructure } from "./economy-liquidation";
import {
	createGame,
	endTurn,
	FUEL_COST_CR,
	resolveBlackHole,
	rollDiceAndMove,
	rollTwoDice,
} from "./game";
import type { AiProfileId, GameState, SeatController } from "./types";

/** Deterministic LCG (same family as the engine's documented fallback). */
function lcg(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
		return state / 4294967296;
	};
}

/** Reserve buffers keep the simulated human commander liquid. */
const BUY_RESERVE_CR = 150;
const OUTPOST_RESERVE_CR = 150;
const STARBASE_RESERVE_CR = 250;

/**
 * M7: the AI sims resolve every auction by all-drop (each seat in turn,
 * final seat included → all-pass), so tiles stay unowned with zero credit
 * flow — the pre-M7 pass semantics the measured convergence bands were
 * tuned against. AI auction bidding itself is covered by ai.test.ts and
 * sim-auction-trade.test.ts.
 */
function dropOutOfAuction(state: GameState): GameState {
	let guard = 0;
	while (state.phase === "awaitingAuction" && state.auction) {
		guard += 1;
		if (guard > 16) throw new Error("auction stall in ai-balance sim");
		const bidderId = state.auction.order[state.auction.cursor];
		if (bidderId === undefined) throw new Error("empty auction order");
		state = dropOut(state, bidderId).state;
	}
	return state;
}

/** Stall detectors — never a hidden round cap (docs/5-milestone-polish.md §4). */
const MAX_TURNS = 1500;
const AI_TURN_GUARD = 200;
const SUB_PHASE_GUARD = 60;
const LIQUIDATION_GUARD = 80;

interface MatchReport {
	readonly seed: number;
	readonly playerCount: number;
	readonly mode: "allAi" | "humanVsAi";
	readonly turns: number;
	readonly winnerId: number;
	readonly victoryReason: string;
}

function active(state: GameState) {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new Error("simulation lost the active commander");
	return player;
}

function assertInvariants(state: GameState, where: string): void {
	for (const player of state.players) {
		if (player.credits < 0) {
			throw new Error(`${where}: negative balance leak — ${player.name} at ${player.credits}`);
		}
	}
	for (const [key, holding] of Object.entries(state.ownership)) {
		if (!state.players[holding.ownerId]) {
			throw new Error(`${where}: holding on tile ${key} references a missing owner`);
		}
	}
}

/**
 * Drives one AI seat's full turn with the pure policy + view-parity settling:
 * resolveLanding after roll/escape, commitPendingCard after a draw, endTurn
 * after a hold. Returns when the turn hands off (human seat / endTurn), the
 * match ends, or the guard trips.
 */
function playAiTurn(state: GameState, rng: () => number): GameState {
	let guard = 0;
	while (state.phase !== "gameOver") {
		guard += 1;
		if (guard > AI_TURN_GUARD) throw new Error(`ai turn stall in ${state.phase}`);
		if (state.phase === "awaitingAuction") {
			state = dropOutOfAuction(state);
			continue;
		}
		const me = active(state);
		if (me.controller !== "ai") return state;
		const action = chooseAiAction(state, rng);
		state = applyAiAction(state, action, rng).state;
		// One turn per call: the explicit endTurn handoff (and a hold-orbit
		// escape, which the engine files before the turn closes) return here.
		if (action.kind === "endTurn") return state;
		if (action.kind === "blackHole" && action.choice === "hold") {
			return endTurn(state);
		}
		if (action.kind === "card") {
			state = commitPendingCard(state).state;
		} else if (action.kind === "roll" || action.kind === "blackHole") {
			if (state.phase === "rolling") state = resolveLanding(state).state;
		}
	}
	return state;
}

/** Deterministic liquidation policy (M4 balance-test parity). */
function liquidateUntilSettled(state: GameState): { state: GameState; turnEnded: boolean } {
	let guard = 0;
	while (state.phase === "awaitingLiquidation") {
		guard += 1;
		if (guard > LIQUIDATION_GUARD) throw new Error("liquidation stall");
		const me = active(state);
		const tiles = Object.keys(state.ownership)
			.map(Number)
			.filter((tile) => state.ownership[tile]?.ownerId === me.id)
			.sort((a, b) => a - b);
		let acted = false;
		for (const tile of tiles) {
			const holding = state.ownership[tile];
			if (!holding || holding.mortgaged) continue;
			if (holding.starbase) {
				state = sellStructure(state, tile, "starbase").state;
				acted = true;
				break;
			}
			if (holding.outposts > 0) {
				state = sellStructure(state, tile, "outpost").state;
				acted = true;
				break;
			}
			state = mortgageProperty(state, tile).state;
			acted = true;
			break;
		}
		if (!acted) {
			return { state: declareBankruptcy(state).state, turnEnded: true };
		}
		if (state.phase !== "awaitingLiquidation") break;
	}
	return { state, turnEnded: false };
}

/** The simple human commander policy (M4 balance-test parity). */
function playHumanTurn(state: GameState, rng: () => number): GameState {
	if (state.phase !== "rolling") throw new Error(`turn started outside rolling (${state.phase})`);
	state = rollDiceAndMove(state, rollTwoDice(rng)).state;
	if (state.phase === "rolling") state = resolveLanding(state).state;

	let subGuard = 0;
	while (state.phase !== "rolling" && state.phase !== "gameOver") {
		subGuard += 1;
		if (subGuard > SUB_PHASE_GUARD) throw new Error(`sub-phase stall in ${state.phase}`);
		switch (state.phase) {
			case "awaitingBlackHoleChoice": {
				const me = active(state);
				if (me.escapeThrusters > 0) {
					state = resolveBlackHole(state, "thruster").state;
					if (state.phase === "rolling") state = resolveLanding(state).state;
				} else if (me.credits >= FUEL_COST_CR) {
					state = resolveBlackHole(state, "fuel").state;
					if (state.phase === "rolling") state = resolveLanding(state).state;
				} else {
					return endTurn(resolveBlackHole(state, "hold").state);
				}
				break;
			}
			case "awaitingCard": {
				state = drawPendingCard(state, rng).state;
				state = commitPendingCard(state).state;
				break;
			}
			case "awaitingLandingAction": {
				const action = pendingAction(state);
				if (action.kind === "buy") {
					const space = getSpace(action.tile);
					const price = "price" in space ? space.price : 0;
					const me = active(state);
					state = (me.credits >= price + BUY_RESERVE_CR ? buy(state) : pass(state)).state;
				} else if (action.kind === "upgrade") {
					const options = upgradeOptions(state, action.tile);
					const me = active(state);
					if (options?.canStarbase && me.credits >= options.starbaseCost + STARBASE_RESERVE_CR) {
						state = build(state, "starbase").state;
					} else if (
						options?.canOutpost &&
						me.credits >= options.outpostCost + OUTPOST_RESERVE_CR
					) {
						state = build(state, "outpost").state;
					}
					state = skipUpgrade(state).state;
				} else if (action.kind === "takeover") {
					state = declineTakeover(state).state;
				} else {
					throw new Error(`unexpected landing prompt: ${action.kind}`);
				}
				break;
			}
			case "awaitingLiquidation": {
				const result = liquidateUntilSettled(state);
				state = result.state;
				if (result.turnEnded) return state;
				break;
			}
			case "awaitingAuction": {
				state = dropOutOfAuction(state);
				break;
			}
			default:
				throw new Error(`unknown phase ${state.phase satisfies never}`);
		}
	}
	if (state.phase === "gameOver") return state;
	return endTurn(state);
}

function seatPlan(
	mode: "allAi" | "humanVsAi",
	playerCount: number,
): Array<{ controller: SeatController; aiProfile: AiProfileId | null }> {
	const plan: Array<{ controller: SeatController; aiProfile: AiProfileId | null }> = [];
	for (let seat = 0; seat < playerCount; seat += 1) {
		if (mode === "humanVsAi" && seat === 0) {
			plan.push({ controller: "human", aiProfile: null });
		} else {
			plan.push({
				controller: "ai",
				aiProfile: seat % 2 === 0 ? "conservative" : "aggressive",
			});
		}
	}
	return plan;
}

function simulateMatch(
	seed: number,
	playerCount: 2 | 3 | 4,
	mode: "allAi" | "humanVsAi",
): MatchReport {
	const rng = lcg(seed);
	const plan = seatPlan(mode, playerCount);
	const state0 = createGame(playerCount, {
		seats: plan.map((seat, index) => ({
			name: `SEAT-${index}`,
			controller: seat.controller,
			aiProfile: seat.aiProfile,
		})),
	});
	let state = state0;
	let turns = 0;
	while (state.phase !== "gameOver") {
		turns += 1;
		if (turns > MAX_TURNS) {
			throw new Error(
				`seed ${seed} (${playerCount}P ${mode}) stalled past ${MAX_TURNS} turns (round ${state.round})`,
			);
		}
		const me = active(state);
		state = me.controller === "ai" ? playAiTurn(state, rng) : playHumanTurn(state, rng);
		assertInvariants(state, `seed ${seed} turn ${turns}`);
	}
	const survivors = state.players.filter((p) => !p.bankrupt);
	if (survivors.length !== 1) {
		throw new Error(`seed ${seed}: ${survivors.length} commanders still standing at gameOver`);
	}
	if (state.victoryReason !== "lastStanding") {
		throw new Error(`seed ${seed}: expected elimination victory, got ${state.victoryReason}`);
	}
	return {
		seed,
		playerCount,
		mode,
		turns,
		winnerId: state.winnerId ?? -1,
		victoryReason: state.victoryReason,
	};
}

function runBatch(
	playerCount: 2 | 3 | 4,
	mode: "allAi" | "humanVsAi",
	count: number,
): MatchReport[] {
	const reports: MatchReport[] = [];
	for (let i = 0; i < count; i += 1) {
		reports.push(simulateMatch(0xa1610000 + playerCount * 1000 + i, playerCount, mode));
	}
	return reports;
}

function stats(reports: readonly MatchReport[]): { min: number; max: number; median: number } {
	const turns = reports.map((r) => r.turns).sort((a, b) => a - b);
	const mid = Math.floor(turns.length / 2);
	return {
		min: turns[0] ?? 0,
		max: turns[turns.length - 1] ?? 0,
		median:
			turns.length % 2 === 0 ? ((turns[mid - 1] ?? 0) + (turns[mid] ?? 0)) / 2 : (turns[mid] ?? 0),
	};
}

describe("All-AI spectator matches (pure policy, deterministic)", () => {
	it("2-player All-AI matches finish cleanly by elimination", () => {
		const reports = runBatch(2, "allAi", 12);
		const { min, max, median } = stats(reports);
		expect(reports).toHaveLength(12);
		// Measured distribution (12 seeds): 54–164 turns, median 91. Aggressive
		// expansion converges faster than the M4 simple-policy duels (69–303);
		// the band keeps ~1.8× headroom so economy regressions still trip it.
		expect(min).toBeGreaterThanOrEqual(30);
		expect(max).toBeLessThanOrEqual(300);
		expect(median).toBeGreaterThanOrEqual(50);
		expect(median).toBeLessThanOrEqual(160);
		const winners = new Set(reports.map((r) => r.winnerId));
		// Both profiles must be able to win — no structural seat advantage.
		expect(winners.size).toBeGreaterThanOrEqual(2);
	});

	it("3- and 4-player All-AI matches finish cleanly by elimination", () => {
		const three = runBatch(3, "allAi", 8);
		const four = runBatch(4, "allAi", 8);
		// Measured: 3P 146–263 (median 196.5), 4P 155–390 (median 294.5).
		const threeStats = stats(three);
		const fourStats = stats(four);
		expect(threeStats.min).toBeGreaterThanOrEqual(80);
		expect(threeStats.max).toBeLessThanOrEqual(500);
		expect(threeStats.median).toBeGreaterThanOrEqual(110);
		expect(threeStats.median).toBeLessThanOrEqual(300);
		expect(fourStats.min).toBeGreaterThanOrEqual(90);
		expect(fourStats.max).toBeLessThanOrEqual(700);
		expect(fourStats.median).toBeGreaterThanOrEqual(160);
		expect(fourStats.median).toBeLessThanOrEqual(450);
		const winners = new Set(four.map((r) => r.winnerId));
		expect(winners.size).toBeGreaterThanOrEqual(2);
	});
});

describe("Human-vs-AI mixed matches", () => {
	it("finish cleanly by elimination with the simple human policy", () => {
		const reports = runBatch(2, "humanVsAi", 12);
		const { min, max, median } = stats(reports);
		expect(reports).toHaveLength(12);
		// Measured: 78–156 turns, median 122.5 — the AI holds its own against
		// the M4 reserve-buffer commander in both directions.
		expect(min).toBeGreaterThanOrEqual(45);
		expect(max).toBeLessThanOrEqual(300);
		expect(median).toBeGreaterThanOrEqual(55);
		expect(median).toBeLessThanOrEqual(190);
		const winners = new Set(reports.map((r) => r.winnerId));
		// Human and AI seats must both be able to win.
		expect(winners.size).toBeGreaterThanOrEqual(2);
	});

	it("4-seat mixed matches (1 human + 3 AI) converge too", () => {
		const reports = runBatch(4, "humanVsAi", 8);
		// Measured: 149–382 turns, median 286.
		const { min, max, median } = stats(reports);
		expect(min).toBeGreaterThanOrEqual(90);
		expect(max).toBeLessThanOrEqual(700);
		expect(median).toBeGreaterThanOrEqual(160);
		expect(median).toBeLessThanOrEqual(450);
		for (const report of reports) {
			expect(report.turns).toBeGreaterThan(0);
		}
	});
});

describe("AI simulation determinism", () => {
	it("replays a seeded match byte-identically", () => {
		const first = simulateMatch(0xa1610000 + 2 * 1000, 2, "allAi");
		const replay = simulateMatch(0xa1610000 + 2 * 1000, 2, "allAi");
		expect(replay).toEqual(first);
	});

	it("never hides a round cap — every match ends by lastStanding", () => {
		const reports = [...runBatch(2, "allAi", 4), ...runBatch(3, "humanVsAi", 4)];
		for (const report of reports) {
			expect(report.victoryReason).toBe("lastStanding");
		}
	});
});
