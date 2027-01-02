/**
 * M4 automated balance & simulation pass (docs/5-milestone-polish.md §4).
 *
 * Deterministic headless matches — one injected LCG per match feeds both the
 * dice and the card decks, every Speed Modifier stays OFF — proving standard
 * games finish cleanly by elimination: zero crashes, zero stalls, zero
 * hidden caps, and no negative-balance leaks. The simulated commanders use
 * a deliberately simple policy (buy with a reserve buffer, build when
 * comfortable, liquidate structures → mortgage → bankruptcy) so the numbers
 * measure the *economy*, not superhuman play.
 */
import { describe, expect, it } from "vitest";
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
import type { GameState } from "./types";

/** Deterministic LCG (same family as the engine's documented fallback). */
function lcg(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
		return state / 4294967296;
	};
}

/** Reserve buffers keep simulated commanders liquid for fuel/rent. */
const BUY_RESERVE_CR = 150;
const OUTPOST_RESERVE_CR = 150;
const STARBASE_RESERVE_CR = 250;

/**
 * M7: balance sims resolve every auction by all-drop — each seat in turn
 * drops out (the final seat included → all-pass), so the tile stays unowned
 * with zero credit flow: exactly the pre-M7 pass semantics the measured
 * bands were tuned against. Auction winning is exercised by
 * sim-auction-trade.test.ts instead.
 */
function dropOutOfAuction(state: GameState): GameState {
	let guard = 0;
	while (state.phase === "awaitingAuction" && state.auction) {
		guard += 1;
		if (guard > 16) throw new Error("auction stall in balance sim");
		const bidderId = state.auction.order[state.auction.cursor];
		if (bidderId === undefined) throw new Error("empty auction order");
		state = dropOut(state, bidderId).state;
	}
	return state;
}

/** Stall detectors — never a hidden round cap (docs/5-milestone-polish.md §4). */
const MAX_TURNS = 1500;
const SUB_PHASE_GUARD = 60;
const LIQUIDATION_GUARD = 80;

interface MatchReport {
	readonly seed: number;
	readonly playerCount: number;
	readonly turns: number;
	readonly winnerId: number;
	readonly victoryReason: string;
}

function current(state: GameState) {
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
 * Deterministic liquidation policy: sell structures, then mortgage, then
 * declare bankruptcy when nothing can be raised. Returns the state plus
 * whether the turn ended (bankruptcy advances the turn inside the engine).
 */
function liquidateUntilSettled(state: GameState): { state: GameState; turnEnded: boolean } {
	let guard = 0;
	while (state.phase === "awaitingLiquidation") {
		guard += 1;
		if (guard > LIQUIDATION_GUARD) throw new Error("liquidation stall");
		const me = current(state);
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
			// Nothing left to raise — the engine guards affordability.
			return { state: declareBankruptcy(state).state, turnEnded: true };
		}
		if (state.phase !== "awaitingLiquidation") break;
	}
	return { state, turnEnded: false };
}

/** Plays one full commander turn; the engine phase machine drives the flow. */
function playTurn(state: GameState, rng: () => number): GameState {
	if (state.phase !== "rolling") throw new Error(`turn started outside rolling (${state.phase})`);
	const roll = rollTwoDice(rng);
	state = rollDiceAndMove(state, roll).state;
	// Flight settled: mirror the view layer's settleLanding() (rolling only —
	// fuel debts and Black Hole decisions keep priority).
	if (state.phase === "rolling") state = resolveLanding(state).state;

	let subGuard = 0;
	while (state.phase !== "rolling" && state.phase !== "gameOver") {
		subGuard += 1;
		if (subGuard > SUB_PHASE_GUARD) throw new Error(`sub-phase stall in ${state.phase}`);
		switch (state.phase) {
			case "awaitingBlackHoleChoice": {
				const me = current(state);
				if (me.escapeThrusters > 0) {
					state = resolveBlackHole(state, "thruster").state;
					if (state.phase === "rolling") state = resolveLanding(state).state;
				} else if (me.credits >= FUEL_COST_CR) {
					state = resolveBlackHole(state, "fuel").state;
					if (state.phase === "rolling") state = resolveLanding(state).state;
				} else {
					// Hold orbit: the engine files the beat, then the turn ends
					// immediately (view-layer parity).
					state = resolveBlackHole(state, "hold").state;
					return endTurn(state);
				}
				break;
			}
			case "awaitingCard": {
				state = drawPendingCard(state, rng).state;
				state = commitPendingCard(state).state;
				// Card movement never re-resolves landings (documented M3 rule).
				break;
			}
			case "awaitingLandingAction": {
				const action = pendingAction(state);
				if (action.kind === "buy") {
					const space = getSpace(action.tile);
					const price = "price" in space ? space.price : 0;
					const me = current(state);
					state = (me.credits >= price + BUY_RESERVE_CR ? buy(state) : pass(state)).state;
				} else if (action.kind === "upgrade") {
					const options = upgradeOptions(state, action.tile);
					const me = current(state);
					if (
						options &&
						me.credits >= options.starbaseCost + STARBASE_RESERVE_CR &&
						options.canStarbase
					) {
						state = build(state, "starbase").state;
					} else if (
						options &&
						me.credits >= options.outpostCost + OUTPOST_RESERVE_CR &&
						options.canOutpost
					) {
						state = build(state, "outpost").state;
					}
					// The prompt stays open after a build (REV-1) — always close it.
					state = skipUpgrade(state).state;
				} else if (action.kind === "takeover") {
					// Modifiers are OFF in standard matches; defensive fallback.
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

function simulateMatch(seed: number, playerCount: 2 | 4): MatchReport {
	const rng = lcg(seed);
	let state = createGame(playerCount);
	let turns = 0;
	while (state.phase !== "gameOver") {
		turns += 1;
		if (turns > MAX_TURNS) {
			throw new Error(
				`seed ${seed} (${playerCount}P) stalled past ${MAX_TURNS} turns (round ${state.round})`,
			);
		}
		state = playTurn(state, rng);
		assertInvariants(state, `seed ${seed} turn ${turns}`);
	}
	const winner = state.players.find((p) => p.id === state.winnerId);
	if (!winner) throw new Error(`seed ${seed}: gameOver without a winner id`);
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
		turns,
		winnerId: state.winnerId ?? -1,
		victoryReason: state.victoryReason,
	};
}

function runBatch(playerCount: 2 | 4, count: number): MatchReport[] {
	const reports: MatchReport[] = [];
	for (let i = 0; i < count; i += 1) {
		reports.push(simulateMatch(0x5ace0000 + playerCount * 1000 + i, playerCount));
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

describe("standard-match balance simulation (all Speed Modifiers OFF)", () => {
	it("2-player matches finish cleanly by elimination", () => {
		const reports = runBatch(2, 26);
		const { min, max, median } = stats(reports);
		expect(reports).toHaveLength(26);
		// Measured distribution (26 seeds): 69–303 turns, median 133. The band
		// keeps ~1.5× headroom so economy regressions trip it, while every
		// seeded game stays inside a fast, readable duel range.
		expect(min).toBeGreaterThanOrEqual(45);
		expect(max).toBeLessThanOrEqual(500);
		expect(median).toBeGreaterThanOrEqual(90);
		expect(median).toBeLessThanOrEqual(240);
		const winners = new Set(reports.map((r) => r.winnerId));
		// Both seats must be able to win — no structural seat advantage.
		expect(winners.size).toBeGreaterThanOrEqual(2);
	});

	it("4-player matches finish cleanly by elimination", () => {
		const reports = runBatch(4, 26);
		const { min, max, median } = stats(reports);
		expect(reports).toHaveLength(26);
		// Measured distribution (26 seeds): 237–751 turns, median 418 —
		// four-seat eliminations run longer by construction; same headroom rule.
		expect(min).toBeGreaterThanOrEqual(150);
		expect(max).toBeLessThanOrEqual(1000);
		expect(median).toBeGreaterThanOrEqual(250);
		expect(median).toBeLessThanOrEqual(600);
		const winners = new Set(reports.map((r) => r.winnerId));
		expect(winners.size).toBeGreaterThanOrEqual(2);
	});

	it("50+ seeded standard matches total, all deterministic and re-runnable", () => {
		const two = runBatch(2, 26);
		const four = runBatch(4, 26);
		expect(two.length + four.length).toBeGreaterThanOrEqual(50);
		// Same seed → byte-identical outcome (pure engine, injected rng).
		const replay = simulateMatch(two[0]?.seed ?? 1, 2);
		expect(replay).toEqual(two[0]);
		for (const report of [...two, ...four]) {
			expect(report.victoryReason).toBe("lastStanding");
			expect(report.turns).toBeGreaterThan(0);
		}
	});
});
