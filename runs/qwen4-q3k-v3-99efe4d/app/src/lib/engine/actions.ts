import { getSpace } from "./board";
import {
	canBuildUpgrade,
	computeRent,
	mortgageValue,
	nextUpgradeLevel,
	previousUpgradeLevel,
	upgradeCost,
	upgradeSellValue,
} from "./economy";
import type { GameEvent, TransitionResult } from "./events";
import { currentPlayer } from "./game";
import type { GameState, Player, PropertyRecord } from "./types";

/**
 * Milestone 2/4/7 — property & economic transitions: buying, passing, rent,
 * upgrades, mortgages, debt, Hostile Takeover, and bankruptcy. Split out of
 * `game.ts` so the movement/turn core and the economy actions stay cohesive.
 * Dependency direction is one-way: this module imports `currentPlayer` from
 * `game.ts`; `game.ts` never imports back (no cycle — RFC review M8 #1).
 * Pure TypeScript: every transition returns a new state plus events.
 */

/**
 * Hostile Takeover offer: landing on an opponent's un-upgraded, unmortgaged
 * planet lets the active player buy it from them for 2× its price — but only
 * when they can afford it. Evaluated *before* rent: accepting skips rent
 * entirely, declining falls through to the normal rent/debt path.
 */
export function takeoverOffer(
	state: GameState,
): { readonly spaceIndex: number; readonly price: number; readonly ownerId: number } | null {
	if (state.phase !== "playing" || state.debt !== null || !state.modifiers.hostileTakeover) {
		return null;
	}
	const player = currentPlayer(state);
	const index = player.position;
	const space = getSpace(index);
	if (space.kind !== "property") return null;
	const record = state.ownership[index];
	if (!record || record.ownerId === player.id || record.mortgaged || record.upgrades !== 0) {
		return null;
	}
	const price = space.price * 2;
	if (player.credits < price) return null;
	return { spaceIndex: index, price, ownerId: record.ownerId };
}

/** Accepts a Hostile Takeover: pay 2× price to the owner, worlds transfer. */
export function acceptTakeover(state: GameState): TransitionResult {
	const offer = takeoverOffer(state);
	if (offer === null) return { state, events: [] };
	const player = currentPlayer(state);
	const { spaceIndex, price, ownerId } = offer;
	const ownership: Record<number, PropertyRecord> = {
		...state.ownership,
		[spaceIndex]: { ownerId: player.id, upgrades: 0, mortgaged: false },
	};
	const players = state.players.map((p) => {
		if (p.id === player.id) return { ...p, credits: p.credits - price };
		if (p.id === ownerId) return { ...p, credits: p.credits + price };
		return p;
	});
	return {
		state: { ...state, players, ownership },
		events: [{ kind: "takeover", playerId: player.id, ownerId, spaceIndex, price }],
	};
}

/**
 * Buys the landed unowned property/galaxy for the active player. No-op when
 * the space is not buyable, already owned, or unaffordable (the UI disables
 * the button in that case).
 */
export function buyProperty(state: GameState): TransitionResult {
	if (state.phase !== "playing" || state.debt !== null) return { state, events: [] };
	const player = currentPlayer(state);
	const index = player.position;
	const space = getSpace(index);
	if (space.kind !== "property" && space.kind !== "galaxy") return { state, events: [] };
	if (state.ownership[index] !== undefined) return { state, events: [] };
	if (player.credits < space.price) return { state, events: [] };
	const ownership: Record<number, PropertyRecord> = {
		...state.ownership,
		[index]: { ownerId: player.id, upgrades: 0, mortgaged: false },
	};
	const players = state.players.map((p) =>
		p.id === player.id ? { ...p, credits: p.credits - space.price } : p,
	);
	return {
		state: { ...state, players, ownership },
		events: [{ kind: "bought", playerId: player.id, spaceIndex: index, price: space.price }],
	};
}

/** Declines the landed unowned property. State is unchanged; logs the choice. */
export function passProperty(state: GameState): TransitionResult {
	if (state.phase !== "playing" || state.debt !== null) return { state, events: [] };
	const player = currentPlayer(state);
	const index = player.position;
	const space = getSpace(index);
	if (space.kind !== "property" && space.kind !== "galaxy") return { state, events: [] };
	if (state.ownership[index] !== undefined) return { state, events: [] };
	return { state, events: [{ kind: "passed", playerId: player.id, spaceIndex: index }] };
}

/**
 * Automatically charges rent when the active player lands on another
 * player's unmortgaged property/galaxy. Transfers immediately when affordable;
 * otherwise records a debt owed to the owner. No-op otherwise.
 */
export function applyRent(state: GameState): TransitionResult {
	if (state.phase !== "playing" || state.debt !== null) return { state, events: [] };
	const player = currentPlayer(state);
	const index = player.position;
	const space = getSpace(index);
	if (space.kind !== "property" && space.kind !== "galaxy") return { state, events: [] };
	const record = state.ownership[index];
	if (!record || record.ownerId === player.id || record.mortgaged) return { state, events: [] };
	// Sector Pressure: rents escalate with the round (see economy.ts).
	const rent = computeRent(state.ownership, index, state.round);
	if (rent <= 0) return { state, events: [] };
	if (player.credits >= rent) {
		const players = state.players.map((p) => {
			if (p.id === player.id) return { ...p, credits: p.credits - rent };
			if (p.id === record.ownerId) return { ...p, credits: p.credits + rent };
			return p;
		});
		return {
			state: { ...state, players },
			events: [
				{
					kind: "rent-paid",
					playerId: player.id,
					ownerId: record.ownerId,
					spaceIndex: index,
					amount: rent,
				},
			],
		};
	}
	return {
		state: { ...state, debt: { amount: rent, creditorId: record.ownerId } },
		events: [
			{
				kind: "rent-debt",
				playerId: player.id,
				ownerId: record.ownerId,
				spaceIndex: index,
				amount: rent,
			},
		],
	};
}

/** Builds the next upgrade tier on the active player's landed property. */
export function buildUpgrade(state: GameState): TransitionResult {
	if (state.phase !== "playing" || state.debt !== null) return { state, events: [] };
	const player = currentPlayer(state);
	const index = player.position;
	const space = getSpace(index);
	if (space.kind !== "property") return { state, events: [] };
	if (!canBuildUpgrade(state.ownership, index, player.id)) return { state, events: [] };
	const record = state.ownership[index];
	const level = record ? nextUpgradeLevel(record.upgrades) : null;
	if (level === null || record === undefined) return { state, events: [] };
	const cost = upgradeCost(space);
	if (player.credits < cost) return { state, events: [] };
	const ownership: Record<number, PropertyRecord> = {
		...state.ownership,
		[index]: { ...record, upgrades: level },
	};
	const players = state.players.map((p) =>
		p.id === player.id ? { ...p, credits: p.credits - cost } : p,
	);
	return {
		state: { ...state, players, ownership },
		events: [{ kind: "upgrade-built", playerId: player.id, spaceIndex: index, level, cost }],
	};
}

/** Liquidation: sells the top upgrade tier of an owned property for 50% back. */
export function sellUpgrade(state: GameState, index: number): TransitionResult {
	if (state.phase !== "playing" || state.debt === null) return { state, events: [] };
	const player = currentPlayer(state);
	const record = state.ownership[index];
	const space = getSpace(index);
	if (!record || record.ownerId !== player.id) return { state, events: [] };
	if (space.kind !== "property") return { state, events: [] };
	const level = previousUpgradeLevel(record.upgrades);
	if (level === null) return { state, events: [] };
	const refund = upgradeSellValue(space);
	const ownership: Record<number, PropertyRecord> = {
		...state.ownership,
		[index]: { ...record, upgrades: level },
	};
	const players = state.players.map((p) =>
		p.id === player.id ? { ...p, credits: p.credits + refund } : p,
	);
	return {
		state: { ...state, players, ownership },
		events: [{ kind: "upgrade-sold", playerId: player.id, spaceIndex: index, refund }],
	};
}

/** Liquidation: mortgages an owned, upgrade-free property for 50% of price. */
export function mortgageProperty(state: GameState, index: number): TransitionResult {
	if (state.phase !== "playing" || state.debt === null) return { state, events: [] };
	const player = currentPlayer(state);
	const record = state.ownership[index];
	const space = getSpace(index);
	if (!record || record.ownerId !== player.id || record.mortgaged) return { state, events: [] };
	if (space.kind !== "property" && space.kind !== "galaxy") return { state, events: [] };
	// Upgrades must be sold before a property can be mortgaged.
	if (space.kind === "property" && record.upgrades !== 0) return { state, events: [] };
	const value = mortgageValue(space);
	const ownership: Record<number, PropertyRecord> = {
		...state.ownership,
		[index]: { ...record, mortgaged: true },
	};
	const players = state.players.map((p) =>
		p.id === player.id ? { ...p, credits: p.credits + value } : p,
	);
	return {
		state: { ...state, players, ownership },
		events: [{ kind: "mortgaged", playerId: player.id, spaceIndex: index, value }],
	};
}

/**
 * Pays the outstanding debt from the active player's credits. Settling a bank
 * fuel debt also frees a ship trapped in the Event Horizon. No-op while the
 * player still cannot cover the debt.
 */
export function settleDebt(state: GameState): TransitionResult {
	const debt = state.debt;
	if (!debt || state.phase !== "playing") return { state, events: [] };
	const player = currentPlayer(state);
	if (player.credits < debt.amount) return { state, events: [] };
	let payer: Player = { ...player, credits: player.credits - debt.amount };
	if (debt.creditorId === null && payer.inBlackHole) {
		payer = { ...payer, inBlackHole: false, blackHoleTurns: 0 };
	}
	const players = state.players.map((p) => {
		if (p.id === payer.id) return payer;
		if (debt.creditorId !== null && p.id === debt.creditorId)
			return { ...p, credits: p.credits + debt.amount };
		return p;
	});
	return {
		state: { ...state, players, debt: null },
		events: [
			{
				kind: "debt-settled",
				playerId: player.id,
				creditorId: debt.creditorId,
				amount: debt.amount,
			},
		],
	};
}

/**
 * Eliminates the active player: remaining credits go to the creditor (or the
 * bank), every property they own is released back to unowned, and they are
 * skipped in turn order. Victory triggers immediately when one solvent player
 * remains, so the modal is never a beat late.
 */
export function declareBankruptcy(state: GameState): TransitionResult {
	const debt = state.debt;
	if (!debt || state.phase !== "playing") return { state, events: [] };
	const player = currentPlayer(state);
	const events: GameEvent[] = [];
	const remaining = player.credits;

	const players = state.players.map((p) => {
		if (p.id === player.id) return { ...p, bankrupt: true, credits: 0 };
		if (debt.creditorId !== null && p.id === debt.creditorId)
			return { ...p, credits: p.credits + remaining };
		return p;
	});

	// Spec §4: released properties return to unowned (mortgages are voided).
	const ownership: Record<number, PropertyRecord> = {};
	for (const [key, record] of Object.entries(state.ownership)) {
		if (record.ownerId !== player.id) ownership[Number(key)] = record;
	}

	let next: GameState = { ...state, players, ownership, debt: null, victoryBy: null };
	events.push({
		kind: "bankrupt",
		playerId: player.id,
		creditorId: debt.creditorId,
		credits: remaining,
	});

	const solvent = next.players.filter((p) => !p.bankrupt);
	if (solvent.length <= 1) {
		const winnerId = solvent.length === 1 ? (solvent[0] as Player).id : null;
		next = { ...next, phase: "victory", winnerId, victoryBy: "elimination" };
		if (winnerId !== null) events.push({ kind: "victory", winnerId });
	}
	return { state: next, events };
}
