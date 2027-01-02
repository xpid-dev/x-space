import { auctionMinBid } from "./auction";
import { spaceAt } from "./board";
import {
	countGalaxies,
	isPurchasable,
	nextUpgradeLevel,
	pairIndices,
	upgradeCost,
} from "./economy";
import { isValidTradeOffer } from "./trading";
import {
	type AiProfileId,
	BLACK_HOLE_FUEL_COST,
	type GameState,
	type Player,
	type TradeOffer,
} from "./types";

/**
 * Pure, deterministic AI decisions. Returns an intent only — never mutates
 * state and never duplicates engine formulas; the view layer maps each action
 * onto the existing engine transitions (which re-validate affordability and
 * phase, no-opping on any mismatch). The injected `rng` is used solely to
 * break exact ties when liquidating; omitted rng behaves as `() => 0`.
 */

export type AiAction =
	| { kind: "roll" | "payFuel" | "acknowledgeCard" | "endTurn" }
	| {
			kind: "buy" | "pass" | "build" | "declineUpgrade" | "acceptTakeover" | "declineTakeover";
			spaceIndex: number;
	  }
	| { kind: "liquidate"; spaceIndex: number }
	| { kind: "declareBankruptcy" }
	| { kind: "auctionBid"; amount: number }
	| { kind: "auctionDrop" };

interface ProfileRules {
	/** Minimum credits that must remain after the action (pair completions exempt). */
	reserve: number;
	/** Minimum credits that must remain after building an upgrade. */
	upgradeBuffer: number;
	/** Pay Black Hole fuel immediately instead of rolling for doubles. */
	payFuelImmediately: boolean;
	/** Black Hole failed rolls tolerated before paying fuel. */
	blackHoleRollsBeforePay: number;
}

const PROFILES: Record<AiProfileId, ProfileRules> = {
	conservative: {
		reserve: 400,
		upgradeBuffer: 300,
		payFuelImmediately: true,
		blackHoleRollsBeforePay: 0,
	},
	aggressive: {
		reserve: 150,
		upgradeBuffer: 100,
		payFuelImmediately: false,
		blackHoleRollsBeforePay: 2,
	},
};

function profileOf(player: Player): ProfileRules {
	return PROFILES[player.aiProfile ?? "conservative"];
}

/** True when buying/taking over this property completes the player's color pair. */
function isPairCompletion(state: GameState, player: Player, spaceIndex: number): boolean {
	const space = spaceAt(spaceIndex);
	if (space.kind !== "property") return false;
	return pairIndices(spaceIndex).some(
		(idx) => idx !== spaceIndex && state.ownership[idx]?.ownerId === player.id,
	);
}

function decideBuy(state: GameState, player: Player, spaceIndex: number): AiAction {
	const space = spaceAt(spaceIndex);
	if (!isPurchasable(space) || player.credits < space.price) {
		return { kind: "pass", spaceIndex };
	}
	// Pair completions always pay: the System Bonus rent doubles the pair.
	if (isPairCompletion(state, player, spaceIndex)) return { kind: "buy", spaceIndex };
	if (player.credits - space.price >= profileOf(player).reserve) {
		return { kind: "buy", spaceIndex };
	}
	return { kind: "pass", spaceIndex };
}

function decideUpgrade(state: GameState, player: Player, spaceIndex: number): AiAction {
	const next = nextUpgradeLevel(state, spaceIndex);
	if (next === null || player.credits < upgradeCost(spaceIndex)) {
		return { kind: "declineUpgrade", spaceIndex };
	}
	if (player.credits - upgradeCost(spaceIndex) >= profileOf(player).upgradeBuffer) {
		return { kind: "build", spaceIndex };
	}
	return { kind: "declineUpgrade", spaceIndex };
}

function decideTakeover(state: GameState, player: Player, spaceIndex: number): AiAction {
	const space = spaceAt(spaceIndex);
	if (!isPurchasable(space) || player.credits < 2 * space.price) {
		return { kind: "declineTakeover", spaceIndex };
	}
	const rules = profileOf(player);
	const post = player.credits - 2 * space.price;
	if (player.aiProfile === "conservative" && !isPairCompletion(state, player, spaceIndex)) {
		return { kind: "declineTakeover", spaceIndex };
	}
	if (post >= rules.reserve) {
		return { kind: "acceptTakeover", spaceIndex };
	}
	return { kind: "declineTakeover", spaceIndex };
}

function decideBlackHole(player: Player): AiAction {
	const rules = profileOf(player);
	if (player.credits >= BLACK_HOLE_FUEL_COST) {
		if (rules.payFuelImmediately || player.blackHoleTurns >= rules.blackHoleRollsBeforePay) {
			return { kind: "payFuel" };
		}
	}
	return { kind: "roll" };
}

interface LiquidationCandidate {
	spaceIndex: number;
	/** 0 = sell an upgrade, 1 = mortgage a level-0 holding. */
	kind: 0 | 1;
	/** Sort keys: higher upgrade level first, then lower value, then lower base rent. */
	value: number;
	baseRent: number;
	price: number;
}

function liquidationCandidates(state: GameState, player: Player): LiquidationCandidate[] {
	const candidates: LiquidationCandidate[] = [];
	for (const [key, ownership] of Object.entries(state.ownership)) {
		if (ownership.ownerId !== player.id) continue;
		const spaceIndex = Number(key);
		const space = spaceAt(spaceIndex);
		if (!isPurchasable(space)) continue;
		if (ownership.upgradeLevel > 0) {
			candidates.push({
				spaceIndex,
				kind: 0,
				value: -ownership.upgradeLevel,
				baseRent: space.rentTiers.base,
				price: space.price,
			});
		} else if (!ownership.mortgaged) {
			candidates.push({
				spaceIndex,
				kind: 1,
				value: 0,
				baseRent: space.rentTiers.base,
				price: space.price,
			});
		}
	}
	candidates.sort(
		(a, b) =>
			a.kind - b.kind ||
			a.value - b.value ||
			a.baseRent - b.baseRent ||
			a.price - b.price ||
			a.spaceIndex - b.spaceIndex,
	);
	return candidates;
}

function decideLiquidation(state: GameState, player: Player, rng: () => number): AiAction {
	const pending = state.pendingAction;
	if (pending?.kind !== "liquidation") return { kind: "declareBankruptcy" };
	if (player.credits >= pending.amount) return { kind: "declareBankruptcy" };
	const candidates = liquidationCandidates(state, player);
	if (candidates.length === 0) return { kind: "declareBankruptcy" };
	// Break exact ties (identical sort keys) with the injected rng.
	const first = candidates[0] as LiquidationCandidate;
	const tied = candidates.filter(
		(c) =>
			c.kind === first.kind &&
			c.value === first.value &&
			c.baseRent === first.baseRent &&
			c.price === first.price,
	);
	const pick = tied[Math.floor(rng() * tied.length) % tied.length] ?? first;
	return { kind: "liquidate", spaceIndex: pick.spaceIndex };
}

/**
 * Maximum acceptable auction bid for this bidder. Pair completions are
 * reserve-exempt (mirroring decideBuy, capped at list price); galaxies gain
 * a synergy premium per galaxy already owned; plain sectors are capped at
 * 60% (conservative) / 80% (aggressive) of list price. Non-pair bids also
 * respect the profile reserve.
 */
export function auctionValuation(state: GameState, bidder: Player, spaceIndex: number): number {
	const space = spaceAt(spaceIndex);
	if (!isPurchasable(space)) return 0;
	const aggressive = bidder.aiProfile === "aggressive";
	let cap: number;
	if (isPairCompletion(state, bidder, spaceIndex)) {
		return space.price;
	}
	if (space.kind === "galaxy") {
		cap = Math.floor(
			space.price * (aggressive ? 1.25 : 1) * (1 + 0.15 * countGalaxies(state, bidder.id)),
		);
	} else {
		cap = Math.floor(space.price * (aggressive ? 0.8 : 0.6));
	}
	return Math.max(0, Math.min(cap, bidder.credits - profileOf(bidder).reserve));
}

function decideAuction(state: GameState, bidder: Player): AiAction {
	const pending = state.pendingAction;
	if (pending?.kind !== "auction" || pending.currentBidderId !== bidder.id)
		return { kind: "auctionDrop" };
	const minBid = auctionMinBid(pending);
	const cap = Math.min(auctionValuation(state, bidder, pending.spaceIndex), bidder.credits);
	return minBid <= cap ? { kind: "auctionBid", amount: minBid } : { kind: "auctionDrop" };
}

/** Asset value to the recipient: pair-completion / pair-loss ×1.5, galaxy
 *  synergy premium, thrusters flat 100 CR. */
function assetValueTo(
	state: GameState,
	recipientId: string,
	spaceIndex: number,
	receiving: boolean,
): number {
	const space = spaceAt(spaceIndex);
	if (!isPurchasable(space)) return 0;
	if (space.kind === "galaxy")
		return Math.floor(space.price * (1 + 0.25 * countGalaxies(state, recipientId)));
	const pair = pairIndices(spaceIndex);
	const other = pair.find((idx) => idx !== spaceIndex);
	const ownsOther = other !== undefined && state.ownership[other]?.ownerId === recipientId;
	if (receiving ? ownsOther : state.ownership[spaceIndex]?.ownerId === recipientId && ownsOther)
		return Math.floor(space.price * 1.5);
	return space.price;
}

/**
 * Deterministic AI trade evaluation from the recipient's perspective.
 * Conservative accepts only when what it receives is worth at least what it
 * gives; aggressive tolerates up to 10% of the given value. Invalid offers
 * and human recipients are always rejected.
 */
export function evaluateAiTrade(state: GameState, offer: TradeOffer): boolean {
	const recipient = state.players.find((p) => p.id === offer.recipientId);
	if (recipient?.controller !== "ai") return false;
	if (!isValidTradeOffer(state, offer)) return false;
	const received =
		offer.creditsFromProposer +
		offer.spacesFromProposer.reduce(
			(sum, idx) => sum + assetValueTo(state, recipient.id, idx, true),
			0,
		) +
		(offer.thrustersFromProposer ? 100 : 0);
	const given =
		offer.creditsFromRecipient +
		offer.spacesFromRecipient.reduce(
			(sum, idx) => sum + assetValueTo(state, recipient.id, idx, false),
			0,
		) +
		(offer.thrustersFromRecipient ? 100 : 0);
	if (recipient.aiProfile === "aggressive") return received >= given - Math.floor(given * 0.1);
	return received >= given;
}

export function chooseAiAction(state: GameState, rng: () => number = () => 0): AiAction | null {
	if (state.phase === "gameOver") return null;
	// Auctions rotate bidders independently of the turn owner: branch on the
	// current bidder before the current-player controller gate.
	if (state.phase === "awaitingAuction" && state.pendingAction?.kind === "auction") {
		const pending = state.pendingAction;
		const bidder = state.players.find((p) => p.id === pending.currentBidderId);
		if (bidder?.controller !== "ai" || bidder.bankrupt) return null;
		return decideAuction(state, bidder);
	}
	const player = state.players[state.currentPlayerIndex];
	if (player?.controller !== "ai") return null;
	// A bankrupt AI still hands the console on (its turn is over).
	if (state.phase === "awaitingEndTurn") return { kind: "endTurn" };
	if (player.bankrupt) return null;
	const pending = state.pendingAction;
	switch (state.phase) {
		case "awaitingRoll":
			return player.inBlackHole ? decideBlackHole(player) : { kind: "roll" };
		case "awaitingBuy":
			if (pending?.kind !== "buy") return null;
			return decideBuy(state, player, pending.spaceIndex);
		case "awaitingUpgrade":
			if (pending?.kind !== "upgrade") return null;
			return decideUpgrade(state, player, pending.spaceIndex);
		case "awaitingTakeover":
			if (pending?.kind !== "takeover") return null;
			return decideTakeover(state, player, pending.spaceIndex);
		case "awaitingCard":
			return { kind: "acknowledgeCard" };
		case "awaitingLiquidation":
			return decideLiquidation(state, player, rng);
		case "awaitingAuction":
			// Handled by the bidder-aware branch above; never reached here.
			return null;
		default:
			return null;
	}
}
