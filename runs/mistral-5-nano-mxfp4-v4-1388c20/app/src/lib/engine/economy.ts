import { BOARD } from "./board";
import {
	ASSET_TIERS,
	HOSTILE_TAKEOVER_MULTIPLIER,
	MAX_OUTPOSTS,
	mortgageValue,
	RENT_ESCALATION_INTERVAL,
	RENT_ESCALATION_START_ROUND,
	RENT_ESCALATION_STEP,
	STARBASE_TIER,
	SYSTEM_BONUS_MULTIPLIER,
	upgradeCost,
	upgradeResaleValue,
} from "./rules";
import type {
	AssetState,
	AssetTier,
	BoardSpace,
	GalaxySpace,
	GameState,
	PropertyGroup,
	PropertySpace,
} from "./types";

export function isBuyableSpace(space: BoardSpace): space is PropertySpace | GalaxySpace {
	return space.kind === "property" || space.kind === "galaxy";
}

export function createAssets(): AssetState[] {
	return BOARD.filter(isBuyableSpace).map((space) => ({
		spaceIndex: space.index,
		ownerId: null,
		tier: 0,
		mortgaged: false,
	}));
}

export function spaceAt(index: number): BoardSpace {
	const space = BOARD[index];
	if (!space) throw new RangeError("Space index is outside the board");
	return space;
}

export function assetAt(state: GameState, spaceIndex: number): AssetState {
	const asset = state.assets.find((candidate) => candidate.spaceIndex === spaceIndex);
	if (!asset || !isBuyableSpace(spaceAt(spaceIndex))) {
		throw new RangeError("Space is not a buyable asset");
	}
	return asset;
}

export function playerById(state: GameState, playerId: number) {
	return state.players.find((player) => player.id === playerId) ?? null;
}

export function ownsColorPair(state: GameState, ownerId: number, group: PropertyGroup): boolean {
	const properties = BOARD.filter((space) => space.kind === "property" && space.group === group);
	return properties.every((space) => assetAt(state, space.index).ownerId === ownerId);
}

export function ownedGalaxyCount(state: GameState, ownerId: number): number {
	return state.assets.filter((asset) => {
		return spaceAt(asset.spaceIndex).kind === "galaxy" && asset.ownerId === ownerId;
	}).length;
}

export function ownedOutpostCount(state: GameState, ownerId: number): number {
	return state.assets.reduce((total, asset) => {
		if (asset.ownerId !== ownerId || spaceAt(asset.spaceIndex).kind !== "property") return total;
		return total + Math.min(asset.tier, MAX_OUTPOSTS);
	}, 0);
}

export function rentEscalationMultiplier(round: number): number {
	if (round < RENT_ESCALATION_START_ROUND) return 1;
	const steps = Math.floor((round - RENT_ESCALATION_START_ROUND) / RENT_ESCALATION_INTERVAL) + 1;
	return 1 + steps * RENT_ESCALATION_STEP;
}

function escalatedRent(rent: number, round: number): number {
	return Math.round(rent * rentEscalationMultiplier(round));
}

function propertyRent(
	state: GameState,
	space: PropertySpace,
	ownerId: number | null,
	baseRent: number,
): number {
	const systemBonus =
		ownerId !== null && ownsColorPair(state, ownerId, space.group) ? SYSTEM_BONUS_MULTIPLIER : 1;
	return escalatedRent(baseRent * systemBonus, state.round);
}

export interface RentTableRow {
	readonly index: number;
	readonly baseRent: number;
	readonly escalatedRent: number;
}

export function calculateRent(state: GameState, spaceIndex: number): number {
	const space = spaceAt(spaceIndex);
	if (!isBuyableSpace(space)) return 0;
	const asset = assetAt(state, spaceIndex);
	if (!ASSET_TIERS.some((tier) => tier === asset.tier)) {
		throw new RangeError("Asset tier must be a canonical asset tier");
	}
	if (asset.ownerId === null || asset.mortgaged) return 0;
	const owner = playerById(state, asset.ownerId);
	if (!owner || owner.bankrupt) return 0;

	if (space.kind === "galaxy") {
		const count = ownedGalaxyCount(state, owner.id);
		const rent = space.rentTiers[count - 1];
		if (rent === undefined) throw new RangeError("Galaxy ownership has no rent value");
		return escalatedRent(rent, state.round);
	}

	const baseRent = space.rentTiers[asset.tier];
	if (baseRent === undefined) throw new RangeError("Asset tier has no rent value");
	return propertyRent(state, space, owner.id, baseRent);
}

export function rentTable(state: GameState, spaceIndex: number): readonly RentTableRow[] {
	const space = spaceAt(spaceIndex);
	if (!isBuyableSpace(space)) return [];
	const asset = assetAt(state, spaceIndex);
	if (!ASSET_TIERS.some((tier) => tier === asset.tier)) {
		throw new RangeError("Asset tier must be a canonical asset tier");
	}
	return space.rentTiers.map((baseRent, index) => ({
		index,
		baseRent,
		escalatedRent:
			space.kind === "property"
				? propertyRent(state, space, asset.ownerId, baseRent)
				: escalatedRent(baseRent, state.round),
	}));
}

export function maximumLiquidationValue(state: GameState, playerId: number): number {
	return state.assets.reduce((total, asset) => {
		if (
			asset.ownerId !== playerId ||
			asset.mortgaged ||
			wouldInvalidateUpgrade(state, asset.spaceIndex)
		) {
			return total;
		}
		const space = spaceAt(asset.spaceIndex);
		const resale = space.kind === "property" ? asset.tier * upgradeResaleValue(space.basePrice) : 0;
		return total + resale + mortgageValue(space.basePrice);
	}, 0);
}

export function canSettleDebt(state: GameState): boolean {
	if (state.phase.status !== "liquidation") return false;
	const player = state.players[state.currentPlayerIndex];
	return Boolean(
		player && player.credits + maximumLiquidationValue(state, player.id) >= state.phase.debt,
	);
}

export function canDeclareBankruptcy(state: GameState): boolean {
	if (state.phase.status !== "liquidation") return false;
	if (state.phase.continuation.kind === "upgrade" && !state.phase.mutated) return false;
	return !canSettleDebt(state);
}

export function nextUpgradeTier(tier: AssetTier): AssetTier {
	switch (tier) {
		case 0:
			return 1;
		case 1:
			return 2;
		case 2:
			return 3;
		case 3:
			return 4;
		case 4:
			return 4;
	}
}

export function previousUpgradeTier(tier: AssetTier): AssetTier {
	switch (tier) {
		case 0:
			return 0;
		case 1:
			return 0;
		case 2:
			return 1;
		case 3:
			return 2;
		case 4:
			return 3;
	}
}

export function canUpgrade(state: GameState, spaceIndex: number): boolean {
	const space = spaceAt(spaceIndex);
	if (space.kind !== "property") return false;
	const asset = assetAt(state, spaceIndex);
	const owner = asset.ownerId === null ? null : playerById(state, asset.ownerId);
	if (!owner || owner.bankrupt || asset.mortgaged || asset.tier >= STARBASE_TIER) return false;
	if (asset.tier === MAX_OUTPOSTS) {
		return ownsColorPair(state, owner.id, space.group);
	}
	return true;
}

export function validUpgradeTarget(
	state: GameState,
	spaceIndex: number,
	targetTier: AssetTier,
): boolean {
	const space = spaceAt(spaceIndex);
	if (space.kind !== "property") return false;
	const asset = assetAt(state, spaceIndex);
	if (asset.tier >= STARBASE_TIER || nextUpgradeTier(asset.tier) !== targetTier) return false;
	if (targetTier === STARBASE_TIER && asset.ownerId !== null) {
		const owner = playerById(state, asset.ownerId);
		if (!owner || !ownsColorPair(state, owner.id, space.group)) return false;
	}
	return canUpgrade(state, spaceIndex);
}

export function wouldInvalidateUpgrade(state: GameState, spaceIndex: number): boolean {
	if (state.phase.status !== "liquidation") return false;
	if (state.phase.continuation.kind !== "upgrade") return false;
	return spaceIndex === state.phase.spaceIndex;
}

export function playerNetWorth(state: GameState, playerId: number): number {
	const player = playerById(state, playerId);
	if (!player) throw new RangeError("Net worth requires an existing player");
	return state.assets.reduce((total, asset) => {
		if (asset.ownerId !== playerId) return total;
		if (!ASSET_TIERS.some((tier) => tier === asset.tier)) {
			throw new RangeError("Asset tier must be a canonical asset tier");
		}
		const space = spaceAt(asset.spaceIndex);
		if (!isBuyableSpace(space)) throw new RangeError("Net worth requires buyable assets");
		const invested = space.kind === "property" ? asset.tier * upgradeCost(space.basePrice) : 0;
		return total + space.basePrice + invested;
	}, player.credits);
}

export function takeoverPrice(state: GameState, spaceIndex: number): number | null {
	if (!state.modifiers.hostileTakeover) return null;
	const space = spaceAt(spaceIndex);
	if (space.kind !== "property") return null;
	const asset = assetAt(state, spaceIndex);
	const player = state.players[state.currentPlayerIndex];
	if (!player || asset.ownerId === null || asset.ownerId === player.id || asset.tier !== 0) {
		return null;
	}
	const seller = playerById(state, asset.ownerId);
	if (!seller || seller.bankrupt) return null;
	return space.basePrice * HOSTILE_TAKEOVER_MULTIPLIER;
}

export function releaseAssets(state: GameState, ownerId: number): readonly AssetState[] {
	return state.assets.map((asset) =>
		asset.ownerId === ownerId ? { ...asset, ownerId: null, tier: 0, mortgaged: false } : asset,
	);
}
