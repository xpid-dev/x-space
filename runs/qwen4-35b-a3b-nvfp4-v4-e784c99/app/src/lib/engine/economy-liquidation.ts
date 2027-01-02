/**
 * Liquidation, mortgaging, structure sell-back, bankruptcy, and victory —
 * the M2 endgame of the economy loop (docs/3-milestone-economy.md §4).
 * Split from economy.ts to keep modules cohesive (docs/ENGINEERING.md §1).
 */

import { getSpace } from "./board";
import {
	clonePlayers,
	mortgageValue,
	outpostCost,
	playerAt,
	sellBack,
	starbaseCost,
} from "./economy";
import { appendLog, endTurn } from "./game";
import type { GameState, Holding, Phase, TurnEvent, TurnOutcome } from "./types";

interface LiquidationWork {
	readonly players: ReturnType<typeof clonePlayers>;
	ownership: Record<number, Holding>;
	phase: Phase;
	debt: number | null;
	creditorId: number | null;
	log: string[];
	events: TurnEvent[];
}

/**
 * After any credit injection during liquidation, settle the debt once the
 * commander can cover it: pay the creditor (or burn the fee), close the
 * gate, and return to the rolling phase.
 */
function settleIfAffordable(work: LiquidationWork, state: GameState): void {
	if (work.debt === null) return;
	const me = playerAt(work.players, state.currentPlayerIndex);
	if (me.credits < work.debt) return;
	const creditor =
		work.creditorId !== null
			? work.players.find((p) => p.id === work.creditorId && !p.bankrupt)
			: undefined;
	me.credits -= work.debt;
	if (creditor) creditor.credits += work.debt;
	work.events.push({ type: "debtSettled", amount: work.debt, creditorId: work.creditorId });
	work.log.push(
		creditor
			? `Debt cleared — ${work.debt} CR transferred to ${creditor.name}`
			: `Fee debt cleared — ${work.debt} CR burned`,
	);
	work.debt = null;
	work.creditorId = null;
	work.phase = "rolling";
}

function requireLiquidation(state: GameState, what: string): void {
	if (state.phase !== "awaitingLiquidation") {
		throw new Error(`${what} called outside liquidation (${state.phase})`);
	}
}

/** Mortgages one unmortgaged, structure-free sector of the liquidating commander. */
export function mortgageProperty(state: GameState, tile: number): TurnOutcome {
	requireLiquidation(state, "mortgageProperty");
	const me = playerAt(state.players, state.currentPlayerIndex);
	const holding = state.ownership[tile];
	if (!holding || holding.ownerId !== me.id) throw new Error("mortgageProperty: not your sector");
	if (holding.mortgaged) throw new Error("Sector already mortgaged");
	if (holding.outposts > 0 || holding.starbase) {
		throw new Error("Sell structures before mortgaging");
	}
	const space = getSpace(tile);
	if (space.kind !== "property" && space.kind !== "galaxy") {
		throw new Error("mortgageProperty: not a rentable sector");
	}
	const players = clonePlayers(state.players);
	const borrower = playerAt(players, state.currentPlayerIndex);
	const value = mortgageValue(space.price);
	borrower.credits += value;
	const ownership: Record<number, Holding> = {
		...state.ownership,
		[tile]: { ...holding, mortgaged: true },
	};
	const work: LiquidationWork = {
		players,
		ownership,
		phase: state.phase,
		debt: state.debt,
		creditorId: state.creditorId,
		log: [...state.log],
		events: [{ type: "mortgaged", tile, amount: value }],
	};
	work.log.push(`${borrower.name} mortgages ${space.name} · +${value} CR`);
	settleIfAffordable(work, state);
	return finishLiquidation(state, work);
}

/** Sells one structure (outpost beacon or Starbase citadel) back at 50%. */
export function sellStructure(
	state: GameState,
	tile: number,
	tier: "outpost" | "starbase",
): TurnOutcome {
	requireLiquidation(state, "sellStructure");
	const me = playerAt(state.players, state.currentPlayerIndex);
	const holding = state.ownership[tile];
	if (!holding || holding.ownerId !== me.id) throw new Error("sellStructure: not your sector");
	const space = getSpace(tile);
	if (space.kind !== "property") throw new Error("sellStructure: galaxies host no structures");
	if (tier === "starbase" && !holding.starbase) throw new Error("No Starbase to sell");
	if (tier === "outpost" && holding.outposts < 1) throw new Error("No Outposts to sell");
	const cost = tier === "starbase" ? starbaseCost(space.price) : outpostCost(space.price);
	const amount = sellBack(cost);
	const players = clonePlayers(state.players);
	const seller = playerAt(players, state.currentPlayerIndex);
	seller.credits += amount;
	const ownership: Record<number, Holding> = {
		...state.ownership,
		[tile]:
			tier === "starbase"
				? { ...holding, starbase: false }
				: { ...holding, outposts: holding.outposts - 1 },
	};
	const work: LiquidationWork = {
		players,
		ownership,
		phase: state.phase,
		debt: state.debt,
		creditorId: state.creditorId,
		log: [...state.log],
		events: [{ type: "structureSold", tile, tier, amount }],
	};
	work.log.push(
		`${seller.name} sells ${tier === "starbase" ? "Starbase" : "Outpost"} at ${space.name} · +${amount} CR`,
	);
	settleIfAffordable(work, state);
	return finishLiquidation(state, work);
}

function finishLiquidation(state: GameState, work: LiquidationWork): TurnOutcome {
	return {
		state: {
			...state,
			players: work.players,
			ownership: work.ownership,
			phase: work.phase,
			debt: work.debt,
			creditorId: work.creditorId,
			log: appendLog(work.log, ""),
		},
		events: work.events,
	};
}

/**
 * Declares bankruptcy: the commander is eliminated, remaining credits go to
 * the creditor (fees burn them), every holding is released to unowned with
 * structures cleared, and the turn advances to the next active commander.
 * When only one commander remains, the match ends in Victory.
 */
export function declareBankruptcy(state: GameState): TurnOutcome {
	requireLiquidation(state, "declareBankruptcy");
	const me = playerAt(state.players, state.currentPlayerIndex);
	if (state.debt !== null && me.credits >= state.debt) {
		throw new Error("Cannot declare bankruptcy while able to settle the debt");
	}
	const players = clonePlayers(state.players);
	const loser = playerAt(players, state.currentPlayerIndex);
	loser.bankrupt = true;
	const creditorId = state.creditorId;
	const creditor =
		creditorId !== null ? players.find((p) => p.id === creditorId && !p.bankrupt) : undefined;
	const remaining = loser.credits;
	loser.credits = 0;
	if (creditor) creditor.credits += remaining;
	const ownership: Record<number, Holding> = {};
	for (const [key, holding] of Object.entries(state.ownership)) {
		if (holding.ownerId !== loser.id) ownership[Number(key)] = { ...holding };
	}
	const events: TurnEvent[] = [{ type: "bankrupt", id: loser.id, creditorId }];
	const log: string[] = [
		...state.log,
		creditor
			? `${loser.name} declares bankruptcy · ${remaining} CR seized by ${creditor.name}`
			: `${loser.name} declares bankruptcy · credits burned, holdings released`,
	];
	const active = players.filter((p) => !p.bankrupt);
	const winner = active[0];
	if (!winner) throw new Error("Bankruptcy resolved with no surviving commander");
	if (active.length <= 1) {
		events.push({ type: "victory", id: winner.id });
		log.push(`Mission complete — ${winner.name} stands alone`);
		return {
			state: {
				...state,
				players,
				ownership,
				phase: "gameOver",
				debt: null,
				creditorId: null,
				winnerId: winner.id,
				victoryReason: "lastStanding",
				log: appendLog(log, ""),
			},
			events,
		};
	}
	return {
		state: endTurn({ ...state, players, ownership, phase: "rolling", log }),
		events,
	};
}
