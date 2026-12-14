import { BOARD_SIZE, COLOR_GROUPS, getSpace } from "./board";
import type {
	GameState,
	Holding,
	PendingAction,
	PendingDebt,
	Player,
	PropertySpace,
	RentCharge,
	Space,
} from "./types";

export const MAX_OUTPOSTS = 3;
export const STARBASE_TIER = 4;
export const MORTGAGE_RATE = 0.5;
export const UPGRADE_SELL_RATE = 0.5;
export const HOSTILE_TAKEOVER_MULTIPLIER = 2;
export const SYSTEM_BONUS_MULTIPLIER = 2;
export const RELAY_ESCALATION_INTERVAL_ROUNDS = 6;
export const RELAY_ESCALATION_STEP = 3;

/**
 * Relay Escalation keeps standard matches finite without a hidden round cap.
 * Rounds 1–6 use 1× rent, then rent gains +3× every 6 rounds (×4, ×7, ×10…).
 * The multiplier is surfaced in the HUD, Help handbook, and Property Inspector.
 */
export function rentEscalationMultiplier(round: number): number {
	const safeRound = Number.isFinite(round) ? Math.max(1, Math.floor(round)) : 1;
	return 1 + RELAY_ESCALATION_STEP * Math.floor((safeRound - 1) / RELAY_ESCALATION_INTERVAL_ROUNDS);
}

/** Canonical property rent for a development tier, pair bonus, and round multiplier. */
export function rentForPropertyTier(
	property: PropertySpace,
	tier: number,
	systemBonus: boolean,
	round: number,
): number {
	const safeTier = Math.max(0, Math.min(STARBASE_TIER, Math.floor(tier)));
	const base = property.rentTiers[safeTier] ?? property.baseRent;
	const bonus = systemBonus ? SYSTEM_BONUS_MULTIPLIER : 1;
	return base * bonus * rentEscalationMultiplier(round);
}

/** Canonical galaxy rent for the owner's galaxy count and round multiplier. */
export function rentForGalaxyCount(
	galaxy: Extract<Space, { kind: "galaxy" }>,
	galaxyCount: number,
	round: number,
): number {
	const count = Math.max(1, Math.min(4, Math.floor(galaxyCount)));
	const base = galaxy.rentByGalaxyCount[count - 1] ?? galaxy.rentByGalaxyCount[0];
	return base * rentEscalationMultiplier(round);
}
const EMPTY_HOLDING: Holding = { ownerId: null, upgrades: 0, mortgaged: false };

export function createHoldings(): Holding[] {
	return Array.from({ length: BOARD_SIZE }, () => ({ ...EMPTY_HOLDING }));
}

export function isOwnable(
	space: Space,
): space is PropertySpace | Extract<Space, { kind: "galaxy" }> {
	return space.kind === "property" || space.kind === "galaxy";
}

export function getHolding(state: GameState, spaceIndex: number): Holding {
	return state.holdings[spaceIndex] ?? EMPTY_HOLDING;
}

function withHolding(state: GameState, spaceIndex: number, holding: Holding): Holding[] {
	return state.holdings.map((current, index) => (index === spaceIndex ? holding : current));
}

function withPlayer(state: GameState, playerIndex: number, next: Player): Player[] {
	return state.players.map((player, index) => (index === playerIndex ? next : player));
}

export function upgradeTierName(tier: number): string {
	if (tier >= STARBASE_TIER) return "Starbase";
	if (tier >= 1) return `Outpost ${tier}/3`;
	return "Undeveloped";
}

export function upgradeSellValue(space: PropertySpace): number {
	return Math.floor(space.upgradeCost * UPGRADE_SELL_RATE);
}

export function mortgageValue(space: PropertySpace | Extract<Space, { kind: "galaxy" }>): number {
	return Math.floor(space.basePrice * MORTGAGE_RATE);
}

export function ownsFullGroup(state: GameState, ownerId: number, groupId: string): boolean {
	const group = COLOR_GROUPS.find((candidate) => candidate.id === groupId);
	if (!group) return false;
	return group.spaceIndices.every((index) => getHolding(state, index).ownerId === ownerId);
}

export function playerGalaxyCount(state: GameState, ownerId: number): number {
	let count = 0;
	for (let index = 0; index < state.holdings.length; index++) {
		if (getSpace(index).kind === "galaxy" && getHolding(state, index).ownerId === ownerId) {
			count += 1;
		}
	}
	return count;
}

/** Current rent for a board space, or 0 when unowned, non-ownable, or mortgaged. */
export function rentForSpace(state: GameState, spaceIndex: number): number {
	const space = getSpace(spaceIndex);
	if (!isOwnable(space)) return 0;
	const holding = getHolding(state, spaceIndex);
	if (holding.ownerId === null || holding.mortgaged) return 0;

	if (space.kind === "property") {
		const systemBonus = ownsFullGroup(state, holding.ownerId, space.group);
		return rentForPropertyTier(space, holding.upgrades, systemBonus, state.round);
	}

	return rentForGalaxyCount(space, playerGalaxyCount(state, holding.ownerId), state.round);
}

/** Returns the next legal development tier for an owned planet, or null if maxed/mortgaged. */
export function nextUpgradeTier(
	state: GameState,
	spaceIndex: number,
	ownerId: number,
): number | null {
	const space = getSpace(spaceIndex);
	if (space.kind !== "property") return null;
	const holding = getHolding(state, spaceIndex);
	if (holding.ownerId !== ownerId || holding.mortgaged) return null;
	if (holding.upgrades >= STARBASE_TIER) return null;
	if (holding.upgrades >= MAX_OUTPOSTS) {
		return ownsFullGroup(state, ownerId, space.group) ? STARBASE_TIER : null;
	}
	return holding.upgrades + 1;
}

export interface LandingOptions {
	/** Internal: set false when declining a takeover so rent resolves instead of re-prompting. */
	readonly allowTakeover?: boolean;
}

/** Applies landing consequences: purchase prompt, upgrade prompt, takeover prompt, rent, or debt. */
export function applyLanding(
	state: GameState,
	playerIndex: number,
	spaceIndex: number,
	options?: LandingOptions,
): { state: GameState; rent: RentCharge | null } {
	const space = getSpace(spaceIndex);
	if (!isOwnable(space)) return { state, rent: null };

	const holding = getHolding(state, spaceIndex);
	const actor = state.players[playerIndex];
	if (!actor) return { state, rent: null };

	if (holding.ownerId === null) {
		const pending: PendingAction = {
			kind: "buy",
			playerId: playerIndex,
			spaceIndex,
			price: space.basePrice,
		};
		return { state: { ...state, pending }, rent: null };
	}

	if (holding.ownerId === playerIndex) {
		const nextTier = nextUpgradeTier(state, spaceIndex, playerIndex);
		if (nextTier === null) return { state, rent: null };
		const cost = space.kind === "property" ? space.upgradeCost : 0;
		const pending: PendingAction = {
			kind: "upgrade",
			playerId: playerIndex,
			spaceIndex,
			currentTier: holding.upgrades,
			nextTier,
			cost,
		};
		return { state: { ...state, pending }, rent: null };
	}

	const ownerId = holding.ownerId;
	if (
		options?.allowTakeover !== false &&
		state.modifiers.hostileTakeover &&
		space.kind === "property" &&
		holding.upgrades === 0 &&
		!holding.mortgaged
	) {
		const pending: PendingAction = {
			kind: "takeover",
			playerId: playerIndex,
			spaceIndex,
			ownerId,
			price: space.basePrice * HOSTILE_TAKEOVER_MULTIPLIER,
		};
		return { state: { ...state, pending }, rent: null };
	}

	const escalationMultiplier = rentEscalationMultiplier(state.round);
	if (holding.mortgaged) {
		return {
			state,
			rent: {
				spaceIndex,
				ownerId,
				amount: 0,
				paid: true,
				systemBonus: false,
				galaxyCount: space.kind === "galaxy" ? playerGalaxyCount(state, ownerId) : null,
				skippedMortgaged: true,
				escalationMultiplier,
			},
		};
	}

	const amount = rentForSpace(state, spaceIndex);
	const systemBonus = space.kind === "property" && ownsFullGroup(state, ownerId, space.group);
	const galaxyCount = space.kind === "galaxy" ? playerGalaxyCount(state, ownerId) : null;
	const rent: RentCharge = {
		spaceIndex,
		ownerId,
		amount,
		paid: true,
		systemBonus,
		galaxyCount,
		skippedMortgaged: false,
		escalationMultiplier,
	};

	if (actor.credits >= amount) {
		const payer: Player = { ...actor, credits: actor.credits - amount };
		const owner = state.players[ownerId];
		let players = withPlayer(state, playerIndex, payer);
		if (owner) {
			players = players.map((player, index) =>
				index === ownerId ? { ...player, credits: player.credits + amount } : player,
			);
		}
		return { state: { ...state, players, pending: null }, rent };
	}

	const pending: PendingAction = {
		kind: "debt",
		playerId: playerIndex,
		creditorId: ownerId,
		amount,
		reason: "rent",
		spaceIndex,
	};
	return {
		state: { ...state, pending },
		rent: { ...rent, paid: false },
	};
}

export function buyProperty(state: GameState): GameState {
	const pending = state.pending;
	if (pending?.kind !== "buy") return state;
	const actor = state.players[pending.playerId];
	if (!actor || actor.bankrupt || actor.credits < pending.price) return state;

	const holding = getHolding(state, pending.spaceIndex);
	if (holding.ownerId !== null) return state;
	const space = getSpace(pending.spaceIndex);
	if (!isOwnable(space)) return state;

	const players = withPlayer(state, pending.playerId, {
		...actor,
		credits: actor.credits - pending.price,
	});
	const holdings = withHolding(state, pending.spaceIndex, {
		ownerId: pending.playerId,
		upgrades: 0,
		mortgaged: false,
	});
	return { ...state, players, holdings, pending: null };
}

export function passPurchase(state: GameState): GameState {
	if (state.pending?.kind !== "buy") return state;
	return { ...state, pending: null };
}

export function buildUpgrade(state: GameState): GameState {
	const pending = state.pending;
	if (pending?.kind !== "upgrade") return state;
	const space = getSpace(pending.spaceIndex);
	if (space.kind !== "property") return state;
	const actor = state.players[pending.playerId];
	if (!actor || actor.bankrupt || actor.credits < pending.cost) return state;

	const holding = getHolding(state, pending.spaceIndex);
	const legalTier = nextUpgradeTier(state, pending.spaceIndex, pending.playerId);
	if (holding.ownerId !== pending.playerId || legalTier === null) {
		return state;
	}

	const players = withPlayer(state, pending.playerId, {
		...actor,
		credits: actor.credits - pending.cost,
	});
	const holdings = withHolding(state, pending.spaceIndex, {
		...holding,
		upgrades: legalTier,
	});
	return { ...state, players, holdings, pending: null };
}

export function skipUpgrade(state: GameState): GameState {
	if (state.pending?.kind !== "upgrade") return state;
	return { ...state, pending: null };
}

/** Completes a Hostile Takeover: buyer pays 2× base price directly to the owner. */
export function buyTakeover(state: GameState): GameState {
	const pending = state.pending;
	if (pending?.kind !== "takeover") return state;
	const buyer = state.players[pending.playerId];
	if (!buyer || buyer.bankrupt || buyer.credits < pending.price) return state;
	const space = getSpace(pending.spaceIndex);
	if (space.kind !== "property") return state;
	const holding = getHolding(state, pending.spaceIndex);
	if (holding.ownerId !== pending.ownerId || holding.upgrades !== 0) return state;

	const players = state.players.map((player, index) => {
		if (index === pending.playerId) return { ...player, credits: player.credits - pending.price };
		if (index === pending.ownerId && !player.bankrupt) {
			return { ...player, credits: player.credits + pending.price };
		}
		return player;
	});
	const holdings = withHolding(state, pending.spaceIndex, {
		ownerId: pending.playerId,
		upgrades: 0,
		mortgaged: false,
	});
	return { ...state, players, holdings, pending: null };
}

/** Declines a Hostile Takeover and resolves normal rent for the landing. */
export function passTakeover(state: GameState): GameState {
	const pending = state.pending;
	if (pending?.kind !== "takeover") return state;
	const cleared: GameState = { ...state, pending: null };
	const { state: settled, rent } = applyLanding(cleared, pending.playerId, pending.spaceIndex, {
		allowTakeover: false,
	});
	const lastMove =
		settled.lastMove && settled.lastMove.to === pending.spaceIndex
			? { ...settled.lastMove, rent }
			: settled.lastMove;
	return { ...settled, lastMove };
}

/**
 * Charges a fee directly to a pilot. When credits are insufficient, a pending
 * debt obligation to the relay bank is opened instead of going negative.
 */
export function chargePlayer(
	state: GameState,
	playerId: number,
	amount: number,
	reason: PendingDebt["reason"] = "fee",
): { state: GameState; paid: boolean } {
	if (amount <= 0) return { state, paid: true };
	const actor = state.players[playerId];
	if (!actor || actor.bankrupt) return { state, paid: false };
	if (actor.credits >= amount) {
		const players = withPlayer(state, playerId, {
			...actor,
			credits: actor.credits - amount,
		});
		return { state: { ...state, players }, paid: true };
	}
	const pending: PendingDebt = {
		kind: "debt",
		playerId,
		creditorId: null,
		amount,
		reason,
		spaceIndex: null,
	};
	return { state: { ...state, pending }, paid: false };
}

/**
 * Net worth used by the Turn Limit modifier: credits on hand + base price of
 * every held planet/moon/galaxy + credits invested in Outposts and Starbases.
 */
export function playerNetWorth(state: GameState, playerId: number): number {
	const player = state.players[playerId];
	if (!player || player.bankrupt) return 0;
	let total = player.credits;
	for (let index = 0; index < state.holdings.length; index++) {
		const holding = state.holdings[index];
		if (holding?.ownerId !== playerId) continue;
		const space = getSpace(index);
		if (!isOwnable(space)) continue;
		total += space.basePrice;
		if (space.kind === "property") total += holding.upgrades * space.upgradeCost;
	}
	return total;
}

function liquidationOwner(state: GameState): number | null {
	if (state.pending?.kind === "debt") return state.pending.playerId;
	if (state.turnPhase === "end" || state.winnerId !== null) return null;
	return state.currentPlayerIndex;
}

/** Sells the top upgrade tier on an owned planet back for 50% of its build cost. */
export function sellUpgrade(state: GameState, spaceIndex: number): GameState {
	const ownerId = liquidationOwner(state);
	if (ownerId === null) return state;
	const owner = state.players[ownerId];
	const space = getSpace(spaceIndex);
	const holding = getHolding(state, spaceIndex);
	if (!owner || owner.bankrupt || space.kind !== "property") return state;
	if (holding.ownerId !== ownerId || holding.upgrades <= 0) return state;

	const refund = upgradeSellValue(space);
	const players = withPlayer(state, ownerId, { ...owner, credits: owner.credits + refund });
	const holdings = withHolding(state, spaceIndex, {
		...holding,
		upgrades: holding.upgrades - 1,
	});
	return { ...state, players, holdings };
}

/** Mortgages an un-upgraded owned property or galaxy for 50% of its base price. */
export function mortgageProperty(state: GameState, spaceIndex: number): GameState {
	const ownerId = liquidationOwner(state);
	if (ownerId === null) return state;
	const owner = state.players[ownerId];
	const space = getSpace(spaceIndex);
	const holding = getHolding(state, spaceIndex);
	if (!owner || owner.bankrupt || !isOwnable(space)) return state;
	if (holding.ownerId !== ownerId || holding.mortgaged || holding.upgrades > 0) return state;

	const advance = mortgageValue(space);
	const players = withPlayer(state, ownerId, { ...owner, credits: owner.credits + advance });
	const holdings = withHolding(state, spaceIndex, { ...holding, mortgaged: true });
	return { ...state, players, holdings };
}

/** Pays off the active debt obligation once the debtor can cover the full amount. */
export function payDebt(state: GameState): GameState {
	const pending = state.pending;
	if (pending?.kind !== "debt") return state;
	const debtor = state.players[pending.playerId];
	if (!debtor || debtor.bankrupt || debtor.credits < pending.amount) return state;

	let players = withPlayer(state, pending.playerId, {
		...debtor,
		credits: debtor.credits - pending.amount,
	});
	const creditorId = pending.creditorId;
	if (creditorId !== null) {
		const creditor = state.players[creditorId];
		if (creditor && !creditor.bankrupt) {
			players = players.map((player, index) =>
				index === creditorId ? { ...player, credits: player.credits + pending.amount } : player,
			);
		}
	}
	return { ...state, players, pending: null };
}

function nextActiveIndex(players: readonly Player[], from: number): number | null {
	const count = players.length;
	for (let step = 1; step <= count; step++) {
		const index = (from + step) % count;
		if (!players[index]?.bankrupt) return index;
	}
	return null;
}

/**
 * Eliminates the debtor: remaining credits go to the creditor, holdings return
 * to unowned, the player is skipped, and a sole survivor is marked as winner.
 */
export function declareBankruptcy(state: GameState): GameState {
	const pending = state.pending;
	if (pending?.kind !== "debt") return state;
	const debtor = state.players[pending.playerId];
	if (!debtor || debtor.bankrupt) return state;

	const remaining = Math.max(0, debtor.credits);
	let players = withPlayer(state, pending.playerId, {
		...debtor,
		credits: 0,
		bankrupt: true,
		inBlackHole: false,
		blackHoleTurns: 0,
	});
	const creditorId = pending.creditorId;
	if (creditorId !== null && creditorId !== pending.playerId) {
		players = players.map((player, index) =>
			index === creditorId && !player.bankrupt
				? { ...player, credits: player.credits + remaining }
				: player,
		);
	}

	const holdings = state.holdings.map((holding) =>
		holding.ownerId === pending.playerId ? { ...EMPTY_HOLDING } : holding,
	);

	const survivors = players.filter((player) => !player.bankrupt);
	const winnerId = survivors.length === 1 ? (survivors[0]?.id ?? null) : null;

	if (winnerId !== null) {
		return {
			...state,
			players,
			holdings,
			pending: null,
			pendingCard: null,
			winnerId,
			victoryReason: "elimination",
			currentPlayerIndex: winnerId,
			turnPhase: "end",
			lastRoll: null,
			lastMove: null,
		};
	}

	const nextIndex = nextActiveIndex(players, state.currentPlayerIndex) ?? state.currentPlayerIndex;
	const passedStart = nextIndex <= state.currentPlayerIndex;
	return {
		...state,
		players,
		holdings,
		pending: null,
		pendingCard: null,
		winnerId: null,
		currentPlayerIndex: nextIndex,
		turnPhase: "roll",
		round: passedStart ? state.round + 1 : state.round,
		lastRoll: null,
		lastMove: null,
	};
}

export interface OwnedAsset {
	readonly spaceIndex: number;
	readonly name: string;
	readonly kind: "property" | "galaxy";
	readonly upgrades: number;
	readonly mortgaged: boolean;
	readonly sellRefund: number | null;
	readonly mortgageAdvance: number | null;
}

export function ownedAssets(state: GameState, playerId: number): OwnedAsset[] {
	const assets: OwnedAsset[] = [];
	for (let index = 0; index < state.holdings.length; index++) {
		const holding = getHolding(state, index);
		if (holding.ownerId !== playerId) continue;
		const space = getSpace(index);
		if (!isOwnable(space)) continue;
		assets.push({
			spaceIndex: index,
			name: space.name,
			kind: space.kind,
			upgrades: holding.upgrades,
			mortgaged: holding.mortgaged,
			sellRefund:
				space.kind === "property" && holding.upgrades > 0 ? upgradeSellValue(space) : null,
			mortgageAdvance: !holding.mortgaged && holding.upgrades === 0 ? mortgageValue(space) : null,
		});
	}
	return assets;
}
