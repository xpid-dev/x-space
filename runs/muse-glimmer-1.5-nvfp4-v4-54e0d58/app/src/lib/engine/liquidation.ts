import { getSpace } from "./board";
import { mortgageValue, sellRefund } from "./economy";
import { appendLog, playerById, requirePending, withPlayer } from "./helpers";
import type { GalaxySpace, GameState, Ownership, Player, PropertySpace } from "./types";

/**
 * Settle a liquidation as soon as the debtor can cover the frozen amount.
 * Returns the state unchanged if still short.
 */
function settleIfAffordable(state: GameState): GameState {
	const pending = state.pendingAction;
	if (pending?.type !== "liquidation") return state;
	const debtor = playerById(state, pending.playerId);
	if (debtor.credits < pending.amount) return state;
	const creditor = playerById(state, pending.creditorId);
	let next = withPlayer(state, { ...debtor, credits: debtor.credits - pending.amount });
	next = withPlayer(next, { ...creditor, credits: creditor.credits + pending.amount });
	next = { ...next, pendingAction: null };
	return appendLog(
		next,
		debtor.id,
		"liquidate",
		`${debtor.name} paid ${pending.amount} CR to ${creditor.name} after liquidation`,
	);
}

function liquidationDebtor(
	state: GameState,
	index: number,
): { debtor: Player; space: PropertySpace | GalaxySpace } {
	const pending = requirePending(state, "liquidation");
	if (index === undefined || !Number.isInteger(index)) throw new Error("Invalid property index");
	const space = getSpace(index);
	if (space.kind !== "property" && space.kind !== "galaxy") throw new Error("Not a property");
	const ownership = state.ownership[index];
	if (!ownership || ownership.ownerId !== pending.playerId) {
		throw new Error("Property is not owned by the debtor");
	}
	if (ownership.mortgaged) throw new Error("Property is already mortgaged");
	return { debtor: playerById(state, pending.playerId), space };
}

export function sellUpgrade(state: GameState, index: number): GameState {
	const { debtor, space } = liquidationDebtor(state, index);
	if (space.kind !== "property") throw new Error("Galaxies have no upgrades to sell");
	const ownership = state.ownership[index];
	if (!ownership || (!ownership.starbase && ownership.outposts === 0)) {
		throw new Error("No upgrade to sell on this property");
	}
	const refund = sellRefund(space);
	const updated: Ownership = ownership.starbase
		? { ...ownership, starbase: false }
		: { ...ownership, outposts: (ownership.outposts - 1) as Ownership["outposts"] };
	let next = withPlayer(state, { ...debtor, credits: debtor.credits + refund });
	next = { ...next, ownership: { ...next.ownership, [index]: updated } };
	next = appendLog(
		next,
		debtor.id,
		"liquidate",
		`${debtor.name} sold an upgrade on ${space.name} for ${refund} CR`,
	);
	return settleIfAffordable(next);
}

export function mortgageProperty(state: GameState, index: number): GameState {
	const { debtor, space } = liquidationDebtor(state, index);
	const ownership = state.ownership[index];
	if (!ownership || ownership.starbase || ownership.outposts > 0) {
		throw new Error("Sell all upgrades before mortgaging");
	}
	const payout = mortgageValue(space);
	let next = withPlayer(state, { ...debtor, credits: debtor.credits + payout });
	next = { ...next, ownership: { ...next.ownership, [index]: { ...ownership, mortgaged: true } } };
	next = appendLog(
		next,
		debtor.id,
		"liquidate",
		`${debtor.name} mortgaged ${space.name} for ${payout} CR`,
	);
	return settleIfAffordable(next);
}

export function declareBankruptcy(state: GameState): GameState {
	const pending = requirePending(state, "liquidation");
	const debtor = playerById(state, pending.playerId);
	const creditor = playerById(state, pending.creditorId);
	const remaining = debtor.credits;
	let next = withPlayer(state, { ...debtor, credits: 0, bankrupt: true });
	next = withPlayer(next, { ...creditor, credits: creditor.credits + remaining });
	const ownership = Object.fromEntries(
		Object.entries(next.ownership).filter(([, o]) => o !== undefined && o.ownerId !== debtor.id),
	) as GameState["ownership"];
	next = { ...next, ownership, pendingAction: null };
	const survivors = next.players.filter((p) => !p.bankrupt);
	if (survivors.length === 1) {
		const winner = survivors[0];
		if (winner) next = { ...next, winnerId: winner.id };
	}
	return appendLog(
		next,
		debtor.id,
		"bankruptcy",
		`${debtor.name} went bankrupt and paid ${remaining} CR to ${creditor.name}`,
	);
}
