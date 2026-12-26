import { SPACES, spaceAt } from "./board";
import { activePlayer, withPlayer } from "./players";
import {
	calculateRent,
	isPriced,
	mortgageValue,
	ownsFullPair,
	sellBackValue,
	upgradeCost,
} from "./rent";
import type { ActionResult, GameState, LandingInfo, Player, PropertyTier } from "./types";

export { declareBankruptcy } from "./bankruptcy";
export { nextNonBankruptIndex } from "./players";
export {
	calculateRent,
	isPriced,
	mortgageValue,
	ownsFullPair,
	propertyAt,
	rentMultiplier,
	sellBackValue,
	upgradeCost,
} from "./rent";
export { galaxyCount, pairPartner } from "./valuation";

function fail(state: GameState, reason: string): ActionResult {
	return { state, ok: false, reason };
}

function ok(state: GameState): ActionResult {
	return { state, ok: true };
}

function guardCurrent(state: GameState, playerId: number): string | null {
	if (playerId !== state.currentPlayerIndex) return "not the current player";
	const player = activePlayer(state);
	if (!player || player.bankrupt) return "player is bankrupt";
	return null;
}

/** Compute the post-move offer for the settled state. Pure; transfers nothing. */
export function computeLanding(state: GameState, playerId: number): LandingInfo {
	const player = state.players[playerId];
	if (!player || player.bankrupt || player.inBlackHole) return { kind: "none" };
	const space = spaceAt(player.position);
	if (space.kind === "card") {
		return { kind: "card", spaceIndex: space.index, deck: space.deck };
	}
	if (!isPriced(space)) return { kind: "none" };
	const owned = state.properties[space.index];
	if (!owned) {
		// Always offer the buy: an unaffordable landing is the auction
		// trigger (Pass / dismiss), not a silent skip. LandingDialog
		// disables Buy when credits < price.
		return { kind: "buy", spaceIndex: space.index, price: space.price };
	}
	if (owned.ownerId !== playerId) {
		if (
			state.modifiers.hostileTakeover &&
			space.kind === "property" &&
			owned.tier === 0 &&
			!owned.mortgaged &&
			player.credits >= space.price * 2
		) {
			return {
				kind: "takeover",
				spaceIndex: space.index,
				ownerId: owned.ownerId,
				price: space.price * 2,
			};
		}
		const amount = calculateRent(state, space.index);
		return amount > 0
			? { kind: "rent", spaceIndex: space.index, ownerId: owned.ownerId, amount }
			: { kind: "none" };
	}
	if (owned.mortgaged || space.kind !== "property" || owned.tier >= 4) return { kind: "none" };
	const nextTier = (owned.tier + 1) as PropertyTier;
	const cost = upgradeCost(space, owned.tier);
	if (cost === null) return { kind: "none" };
	if (nextTier === 4 && !ownsFullPair(state, playerId, space)) {
		return player.credits >= cost
			? { kind: "upgrade-locked", spaceIndex: space.index, cost }
			: { kind: "none" };
	}
	return player.credits >= cost
		? { kind: "upgrade", spaceIndex: space.index, nextTier, cost }
		: { kind: "none" };
}

export function buyProperty(state: GameState, playerId: number, spaceIndex: number): ActionResult {
	const guard = guardCurrent(state, playerId);
	if (guard) return fail(state, guard);
	const space = spaceAt(spaceIndex);
	if (!isPriced(space)) return fail(state, "space is not purchasable");
	if (state.properties[spaceIndex]) return fail(state, "already owned");
	const player = activePlayer(state) as Player;
	if (player.credits < space.price) return fail(state, "insufficient credits");
	return ok({
		...state,
		players: withPlayer(state.players, playerId, { credits: player.credits - space.price }),
		properties: {
			...state.properties,
			[spaceIndex]: { ownerId: playerId, tier: 0, mortgaged: false },
		},
	});
}

export function payRent(state: GameState, debtorId: number, spaceIndex: number): ActionResult {
	const guard = guardCurrent(state, debtorId);
	if (guard) return fail(state, guard);
	const owned = state.properties[spaceIndex];
	if (!owned || owned.ownerId === debtorId) return fail(state, "no rent owed");
	const amount = calculateRent(state, spaceIndex);
	if (amount <= 0) return fail(state, "no rent owed");
	const debtor = activePlayer(state) as Player;
	if (debtor.credits < amount) return fail(state, "insufficient credits");
	const creditor = state.players[owned.ownerId];
	if (!creditor || creditor.bankrupt) return fail(state, "creditor unavailable");
	return ok({
		...state,
		players: state.players.map((p) => {
			if (p.id === debtorId) return { ...p, credits: p.credits - amount };
			if (p.id === owned.ownerId) return { ...p, credits: p.credits + amount };
			return { ...p };
		}),
	});
}

export function buildUpgrade(state: GameState, playerId: number, spaceIndex: number): ActionResult {
	const guard = guardCurrent(state, playerId);
	if (guard) return fail(state, guard);
	const space = spaceAt(spaceIndex);
	if (space.kind !== "property") return fail(state, "only planets and moons can be developed");
	const owned = state.properties[spaceIndex];
	if (!owned || owned.ownerId !== playerId) return fail(state, "not your property");
	if (owned.mortgaged) return fail(state, "property is mortgaged");
	if (owned.tier >= 4) return fail(state, "already a Starbase");
	const nextTier = (owned.tier + 1) as PropertyTier;
	if (nextTier === 4 && !ownsFullPair(state, playerId, space)) {
		return fail(state, "Starbase requires the full color pair");
	}
	const cost = upgradeCost(space, owned.tier);
	if (cost === null) return fail(state, "cannot upgrade");
	const player = activePlayer(state) as Player;
	if (player.credits < cost) return fail(state, "insufficient credits");
	return ok({
		...state,
		players: withPlayer(state.players, playerId, { credits: player.credits - cost }),
		properties: { ...state.properties, [spaceIndex]: { ...owned, tier: nextTier } },
	});
}

export function sellUpgrade(state: GameState, playerId: number, spaceIndex: number): ActionResult {
	const guard = guardCurrent(state, playerId);
	if (guard) return fail(state, guard);
	const space = spaceAt(spaceIndex);
	const owned = state.properties[spaceIndex];
	if (!owned || owned.ownerId !== playerId) return fail(state, "not your property");
	if (owned.tier === 0) return fail(state, "no development to sell");
	if (space.kind !== "property") return fail(state, "nothing to sell");
	const value = sellBackValue(space, owned.tier);
	const player = activePlayer(state) as Player;
	return ok({
		...state,
		players: withPlayer(state.players, playerId, { credits: player.credits + value }),
		properties: {
			...state.properties,
			[spaceIndex]: { ...owned, tier: (owned.tier - 1) as PropertyTier },
		},
	});
}

export function mortgageProperty(
	state: GameState,
	playerId: number,
	spaceIndex: number,
): ActionResult {
	const guard = guardCurrent(state, playerId);
	if (guard) return fail(state, guard);
	const space = spaceAt(spaceIndex);
	if (!isPriced(space)) return fail(state, "space cannot be mortgaged");
	const owned = state.properties[spaceIndex];
	if (!owned || owned.ownerId !== playerId) return fail(state, "not your property");
	if (owned.mortgaged) return fail(state, "already mortgaged");
	if (owned.tier > 0) return fail(state, "sell developments before mortgaging");
	const value = mortgageValue(space) as number;
	const player = activePlayer(state) as Player;
	return ok({
		...state,
		players: withPlayer(state.players, playerId, { credits: player.credits + value }),
		properties: { ...state.properties, [spaceIndex]: { ...owned, mortgaged: true } },
	});
}

export function redeemMortgage(
	state: GameState,
	playerId: number,
	spaceIndex: number,
): ActionResult {
	const guard = guardCurrent(state, playerId);
	if (guard) return fail(state, guard);
	const space = spaceAt(spaceIndex);
	if (!isPriced(space)) return fail(state, "space cannot be redeemed");
	const owned = state.properties[spaceIndex];
	if (!owned || owned.ownerId !== playerId || !owned.mortgaged) {
		return fail(state, "not your mortgaged property");
	}
	const cost = mortgageValue(space) as number;
	const player = activePlayer(state) as Player;
	if (player.credits < cost) return fail(state, "insufficient credits");
	return ok({
		...state,
		players: withPlayer(state.players, playerId, { credits: player.credits - cost }),
		properties: { ...state.properties, [spaceIndex]: { ...owned, mortgaged: false } },
	});
}

/**
 * Hostile Takeover: buy an opponent's un-upgraded, unmortgaged planet
 * for 2x its base price. The owner is paid the full 2x price; ownership
 * transfers at tier 0. Galaxies are never takeover-eligible.
 */
export function takeoverProperty(
	state: GameState,
	playerId: number,
	spaceIndex: number,
): ActionResult {
	const guard = guardCurrent(state, playerId);
	if (guard) return fail(state, guard);
	if (!state.modifiers.hostileTakeover) return fail(state, "hostile takeover is disabled");
	const space = spaceAt(spaceIndex);
	if (space.kind !== "property") return fail(state, "only planets can be taken over");
	const owned = state.properties[spaceIndex];
	if (!owned || owned.ownerId === playerId) return fail(state, "not an opponent's property");
	if (owned.tier !== 0) return fail(state, "property is upgraded");
	if (owned.mortgaged) return fail(state, "property is mortgaged");
	const price = space.price * 2;
	const player = activePlayer(state) as Player;
	if (player.credits < price) return fail(state, "insufficient credits");
	const owner = state.players[owned.ownerId];
	if (!owner || owner.bankrupt) return fail(state, "owner unavailable");
	return ok({
		...state,
		players: state.players.map((p) => {
			if (p.id === playerId) return { ...p, credits: p.credits - price };
			if (p.id === owned.ownerId) return { ...p, credits: p.credits + price };
			return { ...p };
		}),
		properties: { ...state.properties, [spaceIndex]: { ...owned, ownerId: playerId, tier: 0 } },
	});
}

/** Net worth: credits + owned property/Galaxy prices; mortgaged at half price. */
export function netWorth(state: GameState, playerId: number): number {
	const player = state.players[playerId];
	if (!player) return 0;
	let total = player.credits;
	for (const [index, prop] of Object.entries(state.properties)) {
		if (prop.ownerId !== playerId) continue;
		const space = SPACES[Number(index)];
		if (!space || !isPriced(space)) continue;
		total += prop.mortgaged ? Math.round(space.price / 2) : space.price;
	}
	return total;
}

/**
 * Turn Limit winner once 20 full rounds have completed (round > 20): the
 * non-bankrupt player with the highest net worth; ties go to the lowest
 * index. Null when the modifier is off, the threshold is unreached, or
 * fewer than two players remain (winnerId owns the last-standing case).
 */
export function turnLimitWinner(state: GameState): number | null {
	if (!state.modifiers.turnLimit || state.round <= 20) return null;
	const survivors = state.players.filter((p) => !p.bankrupt);
	if (survivors.length < 2) return null;
	let best: Player | undefined;
	let bestWorth = Number.NEGATIVE_INFINITY;
	for (const player of survivors) {
		const worth = netWorth(state, player.id);
		if (worth > bestWorth) {
			best = player;
			bestWorth = worth;
		}
	}
	return best?.id ?? null;
}

/** Sole surviving player, or null when 2+ players remain (or all are bankrupt). */
export function winnerId(state: GameState): number | null {
	const survivors = state.players.filter((p) => !p.bankrupt);
	return survivors.length === 1 ? (survivors[0]?.id ?? null) : null;
}
