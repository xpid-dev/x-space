/**
 * Fast-Pace Modifiers — Quick Start dealing, the 20-round Turn Limit net
 * worth decision, and the net-worth calculation (docs/4-milestone-twists.md §2).
 * Pure helpers consumed by game.ts (createGame/endTurn) and the Help screen.
 *
 * Documented two-way-door defaults:
 *  - Net worth = credits + unmortgaged sector prices + structure sell-back
 *    values (the liquidity a commander could actually raise).
 *  - Turn-limit ties break in seat order (lowest active id).
 *  - Quick Start deals 2 distinct unowned properties per player from the
 *    16-tile property pool, seeded by the injected rng.
 */
import { BOARD, PROPERTY_INDICES } from "./board";
import { shuffleIds } from "./cards";
import { outpostCost, sellBack, starbaseCost } from "./economy";
import { appendLog } from "./log";
import type { GameState, Holding } from "./types";

export const TURN_LIMIT_ROUNDS = 20;
export const QUICK_START_DEALS = 2;

/** Liquidity a commander could raise: credits + sectors + structure sell-back. */
export function netWorth(state: GameState, playerId: number): number {
	const player = state.players.find((p) => p.id === playerId);
	if (!player) return 0;
	let worth = player.credits;
	for (const [key, holding] of Object.entries(state.ownership)) {
		if (holding.ownerId !== playerId || holding.mortgaged) continue;
		const space = BOARD.find((s) => s.index === Number(key));
		if (!space || !("price" in space)) continue;
		worth += space.price;
		if (holding.outposts > 0) worth += sellBack(outpostCost(space.price)) * holding.outposts;
		if (holding.starbase) worth += sellBack(starbaseCost(space.price));
	}
	return worth;
}

/**
 * Quick Start: deal 2 random unowned properties per player (seat order) at
 * game start. Returns the state with ownership + dispatch lines applied.
 */
export function quickStartDeal(state: GameState, rng: () => number): GameState {
	const pool = shuffleIds(
		PROPERTY_INDICES.map((index) => String(index)),
		rng,
	).map((value) => Number(value));
	const ownership: Record<number, Holding> = { ...state.ownership };
	const log: string[] = [...state.log];
	let cursor = 0;
	for (const player of state.players) {
		const dealt: string[] = [];
		for (let deal = 0; deal < QUICK_START_DEALS; deal += 1) {
			const tile = pool[cursor];
			cursor += 1;
			if (tile === undefined || ownership[tile]) continue;
			ownership[tile] = { ownerId: player.id, outposts: 0, starbase: false, mortgaged: false };
			const space = BOARD.find((s) => s.index === tile);
			dealt.push(space?.name ?? `Sector ${String(tile).padStart(2, "0")}`);
		}
		log.push(`Quick Start — ${player.name} seeds ${dealt.join(" + ")}`);
	}
	return { ...state, ownership, log: appendLog(log, "") };
}

/**
 * Turn Limit decision: when round 20 completes, the highest net worth among
 * active commanders wins (ties break in seat order). Returns the settled
 * gameOver state, or null when the limit does not fire.
 */
export function evaluateTurnLimit(state: GameState): GameState | null {
	if (!state.modifiers.turnLimit) return null;
	const active = state.players.filter((p) => !p.bankrupt);
	if (active.length <= 1) return null; // Last-man-standing victory already fired.
	let winner = active[0];
	let best = winner ? netWorth(state, winner.id) : 0;
	for (const player of active.slice(1)) {
		const worth = netWorth(state, player.id);
		if (worth > best) {
			winner = player;
			best = worth;
		}
	}
	if (!winner) return null;
	return {
		...state,
		phase: "gameOver",
		winnerId: winner.id,
		victoryReason: "turnLimit",
		log: appendLog(
			state.log,
			`Turn limit reached — ${winner.name} holds the fleet with ${best} CR net worth`,
		),
	};
}
