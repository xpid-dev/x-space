import {
	assetAt,
	isBuyableSpace,
	playerById,
	previousUpgradeTier,
	spaceAt,
	validUpgradeTarget,
	wouldInvalidateUpgrade,
} from "./economy";
import { mortgageValue, upgradeCost, upgradeResaleValue } from "./rules";
import {
	awaitingEnd,
	debtState,
	recordCardDebtMutation,
	refreshLiquidationIntegrity,
} from "./state";
import type { GameState } from "./types";
import { assertGameState } from "./validation";

export function buildUpgrade(state: GameState): GameState {
	assertGameState(state);
	if (state.phase.status !== "upgrade") throw new Error("No upgrade is pending");
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new RangeError("Current player does not exist");
	const space = spaceAt(state.phase.spaceIndex);
	if (
		space.kind !== "property" ||
		!validUpgradeTarget(state, space.index, state.phase.targetTier)
	) {
		throw new Error("Upgrade is no longer available");
	}
	const cost = upgradeCost(space.basePrice);
	const targetTier = state.phase.targetTier;
	if (player.credits < cost) {
		return debtState(state, state.phase.dice, space.index, cost, null, {
			kind: "upgrade",
			targetTier,
		});
	}
	const builder = { ...player, credits: player.credits - cost };
	return awaitingEnd(
		{
			...state,
			players: state.players.map((candidate) =>
				candidate.id === builder.id ? builder : candidate,
			),
			assets: state.assets.map((asset) =>
				asset.spaceIndex === space.index ? { ...asset, tier: targetTier } : asset,
			),
		},
		state.phase.dice,
	);
}

export function skipUpgrade(state: GameState): GameState {
	assertGameState(state);
	if (state.phase.status !== "upgrade") throw new Error("No upgrade is pending");
	return awaitingEnd(state, state.phase.dice);
}

export function cancelUpgrade(state: GameState): GameState {
	assertGameState(state);
	if (state.phase.status !== "liquidation" || state.phase.continuation.kind !== "upgrade") {
		throw new Error("No upgrade liquidation is active");
	}
	if (state.phase.mutated) {
		throw new Error("Liquidation mutations cannot be canceled; pay the fee or declare bankruptcy");
	}
	return awaitingEnd(state, state.phase.dice);
}

export function sellUpgrade(state: GameState, spaceIndex: number): GameState {
	assertGameState(state);
	if (state.phase.status !== "liquidation") throw new Error("Liquidation is not active");
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new RangeError("Current player does not exist");
	const space = spaceAt(spaceIndex);
	if (space.kind !== "property") throw new RangeError("Only planets and moons have upgrades");
	const asset = assetAt(state, spaceIndex);
	if (asset.ownerId !== player.id) throw new Error("No upgrade to sell");
	if (wouldInvalidateUpgrade(state, spaceIndex)) {
		throw new Error("This sale would invalidate the pending upgrade");
	}
	if (asset.tier === 0) throw new Error("No upgrade to sell");
	const seller = { ...player, credits: player.credits + upgradeResaleValue(space.basePrice) };
	return refreshLiquidationIntegrity({
		...recordCardDebtMutation(state, {
			kind: "sell",
			spaceIndex,
			fromTier: asset.tier,
			toTier: previousUpgradeTier(asset.tier),
			proceeds: upgradeResaleValue(space.basePrice),
		}),
		players: state.players.map((candidate) => (candidate.id === seller.id ? seller : candidate)),
		assets: state.assets.map((candidate) =>
			candidate.spaceIndex === spaceIndex
				? { ...candidate, tier: previousUpgradeTier(candidate.tier) }
				: candidate,
		),
		phase: { ...state.phase, mutated: true },
	});
}

export function mortgageProperty(state: GameState, spaceIndex: number): GameState {
	assertGameState(state);
	if (state.phase.status !== "liquidation") throw new Error("Liquidation is not active");
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new RangeError("Current player does not exist");
	const space = spaceAt(spaceIndex);
	if (!isBuyableSpace(space)) throw new RangeError("Space is not a property");
	const asset = assetAt(state, spaceIndex);
	if (asset.ownerId !== player.id || asset.tier !== 0 || asset.mortgaged) {
		throw new Error("Only an unmortgaged, unupgraded asset can be mortgaged");
	}
	if (wouldInvalidateUpgrade(state, spaceIndex)) {
		throw new Error("This mortgage would invalidate the pending upgrade");
	}
	const owner = { ...player, credits: player.credits + mortgageValue(space.basePrice) };
	return refreshLiquidationIntegrity({
		...recordCardDebtMutation(state, {
			kind: "mortgage",
			spaceIndex,
			proceeds: mortgageValue(space.basePrice),
		}),
		players: state.players.map((candidate) => (candidate.id === owner.id ? owner : candidate)),
		assets: state.assets.map((candidate) =>
			candidate.spaceIndex === spaceIndex ? { ...candidate, mortgaged: true } : candidate,
		),
		phase: { ...state.phase, mutated: true },
	});
}

export function payDebt(state: GameState): GameState {
	assertGameState(state);
	if (state.phase.status !== "liquidation") throw new Error("Liquidation is not active");
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new RangeError("Current player does not exist");
	const phase = state.phase;
	if (player.credits < phase.debt) throw new Error("Insufficient credits to pay debt");
	if (
		phase.continuation.kind === "upgrade" &&
		!validUpgradeTarget(state, phase.spaceIndex, phase.continuation.targetTier)
	) {
		throw new Error("The pending upgrade is no longer available");
	}
	const creditor = phase.creditorId === null ? null : playerById(state, phase.creditorId);
	const continuation = phase.continuation;
	if (creditor && (creditor.bankrupt || creditor.id === player.id)) {
		throw new Error("Debt creditor is invalid");
	}
	const payer = { ...player, credits: player.credits - phase.debt };
	const recipient = creditor ? { ...creditor, credits: creditor.credits + phase.debt } : null;
	let next: GameState = {
		...state,
		players: state.players.map((candidate) => {
			if (candidate.id === payer.id) return payer;
			if (recipient && candidate.id === recipient.id) return recipient;
			return candidate;
		}),
	};
	if (continuation.kind === "upgrade") {
		next = {
			...next,
			assets: next.assets.map((asset) =>
				asset.spaceIndex === phase.spaceIndex ? { ...asset, tier: continuation.targetTier } : asset,
			),
		};
	}
	return awaitingEnd(next, phase.dice);
}
