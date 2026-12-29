import { spaceAt } from "./board";
import {
	activePlayer,
	canMortgageAt,
	canRedeemAt,
	computeRent,
	mortgageValueOf,
	nextOwnership,
	redeemCostOf,
	refundFor,
	takeoverOffer,
} from "./economy";
import { findPlayer, transferCredits, withPlayer } from "./players";
import type { GameState, MoveEvent, Ownership, Structure, TransitionResult } from "./types";

/**
 * Debt & liquidation rules (M4 split out of economy.ts): rent charging,
 * structure sales, mortgages, debt settlement, bankruptcy, and the takeover
 * decline path. economy.ts stays the canonical entry point for pricing,
 * rent, and purchases; this module owns what happens when a player cannot
 * pay. Dependency direction is one-way: economy ← debt.
 */

/** Sell the highest structure on a property (Starbase first, else the top outpost). */
export function sellUpgrade(state: GameState, spaceIndex: number): TransitionResult {
	const active = activePlayer(state);
	const space = spaceAt(spaceIndex);
	if (space.kind !== "property") throw new Error("no structures to sell here");
	const own = state.ownership[spaceIndex];
	if (!own || own.ownerId !== active.id) throw new Error("not your property");
	if (!own.starbase && own.outposts === 0) throw new Error("nothing to sell");
	const structure: Structure = own.starbase ? "starbase" : "outpost";
	const refund = refundFor(structure);
	const events: MoveEvent[] = [
		{ type: "sold", playerId: active.id, spaceIndex, structure, refund },
	];
	const patch: Partial<Ownership> = own.starbase
		? { starbase: false }
		: { outposts: (own.outposts - 1) as Ownership["outposts"] };
	const players = withPlayer(state, active.id, { credits: active.credits + refund });
	const ownership = { ...state.ownership, [spaceIndex]: nextOwnership(state, spaceIndex, patch) };
	return settleDebt({ ...state, players, ownership }, events);
}

export function mortgageProperty(state: GameState, spaceIndex: number): TransitionResult {
	const space = spaceAt(spaceIndex);
	if (space.kind !== "property" && space.kind !== "galaxy") {
		throw new Error("cannot mortgage this space");
	}
	if (!canMortgageAt(state, spaceIndex)) {
		throw new Error(
			state.ownership[spaceIndex]?.mortgaged ? "already mortgaged" : "cannot mortgage this space",
		);
	}
	const active = activePlayer(state);
	const value = mortgageValueOf(space.price);
	const events: MoveEvent[] = [{ type: "mortgaged", playerId: active.id, spaceIndex, value }];
	const players = withPlayer(state, active.id, { credits: active.credits + value });
	const ownership = {
		...state.ownership,
		[spaceIndex]: nextOwnership(state, spaceIndex, { mortgaged: true }),
	};
	return settleDebt({ ...state, players, ownership }, events);
}

/** Redeem a mortgage: pay its value plus interest, restore rent eligibility. */
export function redeemMortgage(state: GameState, spaceIndex: number): TransitionResult {
	const space = spaceAt(spaceIndex);
	if (space.kind !== "property" && space.kind !== "galaxy") {
		throw new Error("nothing to redeem here");
	}
	if (!canRedeemAt(state, spaceIndex)) {
		throw new Error(
			state.ownership[spaceIndex]?.mortgaged ? "not your mortgage" : "nothing to redeem here",
		);
	}
	const active = activePlayer(state);
	const cost = redeemCostOf(space.price);
	if (active.credits < cost) throw new Error("insufficient credits to redeem");
	const events: MoveEvent[] = [{ type: "redeemed", playerId: active.id, spaceIndex, cost }];
	const players = withPlayer(state, active.id, { credits: active.credits - cost });
	const ownership = {
		...state.ownership,
		[spaceIndex]: nextOwnership(state, spaceIndex, { mortgaged: false }),
	};
	return { state: { ...state, players, ownership }, events };
}

/** Pay off pending debt when liquidation raised enough credits; else keep it pending. */
function settleDebt(state: GameState, events: MoveEvent[]): TransitionResult {
	const debt = state.pendingDebt;
	if (!debt) return { state, events };
	const debtor = findPlayer(state, debt.playerId);
	if (debtor.credits < debt.amount) return { state, events };
	const players = transferCredits(state, debtor.id, debt.creditorId, debt.amount);
	events.push({
		type: "debt-settled",
		playerId: debtor.id,
		creditorId: debt.creditorId,
		amount: debt.amount,
	});
	return { state: { ...state, players, pendingDebt: null }, events };
}

/**
 * Charge rent on the active player's final landing space (called by the movement
 * pipeline after move resolution). Affordable rent transfers immediately; an
 * unaffordable rent becomes pendingDebt instead of a negative balance.
 */
export function chargeRent(state: GameState, events: MoveEvent[]): GameState {
	const active = activePlayer(state);
	const space = spaceAt(active.pos);
	if (space.kind !== "property" && space.kind !== "galaxy") return state;
	const own = state.ownership[space.index];
	if (!own || own.ownerId === active.id) return state;
	const rent = computeRent(state, space.index);
	if (rent === 0) return state;
	const ownerId = own.ownerId;
	if (active.credits >= rent) {
		const players = transferCredits(state, active.id, ownerId, rent);
		events.push({ type: "rent-charged", payerId: active.id, ownerId, amount: rent });
		return { ...state, players };
	}
	events.push({
		type: "debt-created",
		playerId: active.id,
		creditorId: ownerId,
		amount: rent,
		cause: "rent",
	});
	return { ...state, pendingDebt: { playerId: active.id, creditorId: ownerId, amount: rent } };
}

/** Decline the takeover offer: the deferred rent is charged instead. */
export function declineTakeover(state: GameState): TransitionResult {
	if (!takeoverOffer(state)) throw new Error("no takeover offer here");
	const events: MoveEvent[] = [];
	return { state: chargeRent(state, events), events };
}

/**
 * Declare bankruptcy on the pending debt: the debtor is eliminated, remaining
 * credits transfer to the creditor (bank debt: they vanish), and the estate
 * (structures + mortgage state included) follows the creditor — or releases back
 * to unowned when there is no creditor. Victory fires when one player remains.
 */
export function declareBankruptcy(state: GameState): TransitionResult {
	const debt = state.pendingDebt;
	if (!debt) throw new Error("no pending debt");
	const debtor = findPlayer(state, debt.playerId);
	const transferred = debtor.credits;
	const events: MoveEvent[] = [
		{
			type: "bankrupt",
			playerId: debtor.id,
			creditorId: debt.creditorId,
			transferred,
		},
	];
	// Credits move first (toId null = bank debt: they simply vanish), then the flag.
	let players = transferCredits(state, debtor.id, debt.creditorId, transferred);
	players = withPlayer({ ...state, players }, debtor.id, { bankrupt: true });
	const ownership: Record<number, Ownership> = {};
	for (const [key, own] of Object.entries(state.ownership)) {
		if (own.ownerId === debtor.id) {
			// No creditor: the estate releases back to unowned (entry dropped).
			if (debt.creditorId) ownership[Number(key)] = { ...own, ownerId: debt.creditorId };
		} else {
			ownership[Number(key)] = own;
		}
	}
	let next: GameState = {
		...state,
		players,
		ownership,
		pendingDebt: null,
		endReason: "elimination",
	};
	const remaining = next.players.filter((p) => !p.bankrupt);
	if (remaining.length === 1) {
		const winnerId = remaining[0].id;
		next = { ...next, winnerId };
		events.push({ type: "game-over", winnerId });
	}
	return { state: next, events };
}
