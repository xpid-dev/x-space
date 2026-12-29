import { cardById, creditEffectBasis } from "./cards";
import { liquidationIntegrityHash } from "./debt";
import { assetAt, isBuyableSpace, previousUpgradeTier, spaceAt } from "./economy";
import { ASSET_TIERS, mortgageValue, upgradeResaleValue } from "./rules";
import type {
	AssetState,
	CardDebtMutation,
	CardDebtProvenance,
	DebtContinuation,
	GameState,
	Player,
} from "./types";

type CardContinuation = Extract<DebtContinuation, { kind: "card" }>;

function invalid(): never {
	throw new RangeError("Card liquidation has invalid debt source or amount");
}

function sameAssets(first: readonly AssetState[], second: readonly AssetState[]): boolean {
	if (first.length !== second.length) return false;
	const sortedFirst = [...first].sort((a, b) => a.spaceIndex - b.spaceIndex);
	const sortedSecond = [...second].sort((a, b) => a.spaceIndex - b.spaceIndex);
	return sortedFirst.every(
		(asset, index) =>
			asset.spaceIndex === sortedSecond[index]?.spaceIndex &&
			asset.ownerId === sortedSecond[index]?.ownerId &&
			asset.tier === sortedSecond[index]?.tier &&
			asset.mortgaged === sortedSecond[index]?.mortgaged,
	);
}

function replayMutations(
	state: GameState,
	player: Player,
	provenance: CardDebtProvenance,
): readonly AssetState[] {
	if (!Array.isArray(provenance.mutations)) return invalid();
	let assets = provenance.sourceAssets.map((asset) => ({ ...asset }));
	for (const mutation of provenance.mutations) {
		if (
			!mutation ||
			!Number.isInteger(mutation.spaceIndex) ||
			!Number.isInteger(mutation.proceeds) ||
			mutation.proceeds < 0
		) {
			return invalid();
		}
		const asset = assets.find((candidate) => candidate.spaceIndex === mutation.spaceIndex);
		if (!asset || asset.ownerId !== player.id) return invalid();
		const space = spaceAt(mutation.spaceIndex);
		if (mutation.kind === "sell") {
			if (
				space.kind !== "property" ||
				!ASSET_TIERS.some((tier) => tier === mutation.fromTier) ||
				!ASSET_TIERS.some((tier) => tier === mutation.toTier) ||
				asset.tier === 0 ||
				mutation.fromTier !== asset.tier ||
				mutation.toTier !== previousUpgradeTier(asset.tier) ||
				mutation.proceeds !== upgradeResaleValue(space.basePrice)
			) {
				return invalid();
			}
			assets = assets.map((candidate) =>
				candidate.spaceIndex === mutation.spaceIndex
					? { ...candidate, tier: mutation.toTier }
					: candidate,
			);
		} else if (mutation.kind === "mortgage") {
			if (
				!isBuyableSpace(space) ||
				asset.tier !== 0 ||
				asset.mortgaged ||
				mutation.proceeds !== mortgageValue(space.basePrice)
			) {
				return invalid();
			}
			assets = assets.map((candidate) =>
				candidate.spaceIndex === mutation.spaceIndex
					? { ...candidate, mortgaged: true }
					: candidate,
			);
		} else {
			return invalid();
		}
	}
	for (const replayed of assets) {
		if (!sameAssets([assetAt(state, replayed.spaceIndex)], [replayed])) return invalid();
	}
	return assets;
}

export function migrateLegacyCardDebt(state: GameState): GameState {
	const phase = state.phase;
	const provenance = state.cardDebtProvenance;
	if (phase.status !== "liquidation" || phase.continuation.kind !== "card" || !provenance) {
		return state;
	}
	if (phase.continuation.provenanceHash !== liquidationIntegrityHash(state)) invalid();
	const player = state.players[state.currentPlayerIndex];
	if (!player) invalid();
	const sourceByIndex = new Map(provenance.sourceAssets.map((asset) => [asset.spaceIndex, asset]));
	if (
		sourceByIndex.size !== provenance.sourceAssets.length ||
		provenance.sourceAssets.some(
			(asset) => !state.assets.some((current) => current.spaceIndex === asset.spaceIndex),
		)
	) {
		invalid();
	}
	for (const current of state.assets) {
		if (current.ownerId === player.id && !sourceByIndex.has(current.spaceIndex)) invalid();
	}
	const sourceAssets = state.assets.map((current) => ({
		...(sourceByIndex.get(current.spaceIndex) ?? current),
	}));
	const mutations: CardDebtMutation[] = provenance.mutations ? [...provenance.mutations] : [];
	if (!provenance.mutations) {
		for (const source of [...sourceAssets].sort((a, b) => a.spaceIndex - b.spaceIndex)) {
			if (source.ownerId !== player.id) continue;
			const current = assetAt(state, source.spaceIndex);
			for (let tier = source.tier; tier > current.tier; tier = previousUpgradeTier(tier)) {
				const toTier = previousUpgradeTier(tier);
				mutations.push({
					kind: "sell",
					spaceIndex: source.spaceIndex,
					fromTier: tier,
					toTier,
					proceeds: upgradeResaleValue(spaceAt(source.spaceIndex).basePrice),
				});
			}
			if (!source.mortgaged && current.mortgaged && current.tier === 0) {
				mutations.push({
					kind: "mortgage",
					spaceIndex: source.spaceIndex,
					proceeds: mortgageValue(spaceAt(source.spaceIndex).basePrice),
				});
			}
		}
	}
	const continuation = {
		...phase.continuation,
		sourceAssets,
		originalSourceAssets: sourceAssets,
	};
	const migrated: GameState = {
		...state,
		cardDebtProvenance: { ...provenance, sourceAssets, mutations },
		phase: { ...phase, continuation },
	};
	const hashedContinuation = {
		...continuation,
		provenanceHash: liquidationIntegrityHash(migrated),
	};
	return { ...migrated, phase: { ...phase, continuation: hashedContinuation } };
}

export function assertCardDebtProvenance(state: GameState, continuation: CardContinuation): void {
	if (state.phase.status !== "liquidation") throw new RangeError("Card debt requires liquidation");
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new RangeError("Current player does not exist");
	const provenance = state.cardDebtProvenance;
	if (
		!provenance ||
		!Array.isArray(provenance.sourceAssets) ||
		!Array.isArray(provenance.mutations)
	) {
		invalid();
	}
	const sourceAssets = provenance.sourceAssets;
	const originalFee = provenance.fee;
	if (
		!Array.isArray(continuation.sourceAssets) ||
		!Array.isArray(continuation.originalSourceAssets) ||
		continuation.fee !== originalFee ||
		continuation.originalFee !== originalFee ||
		!sameAssets(continuation.sourceAssets, sourceAssets) ||
		!sameAssets(continuation.originalSourceAssets, sourceAssets)
	) {
		invalid();
	}
	const sourceIndexes = new Set<number>();
	for (const source of sourceAssets) {
		if (
			!source ||
			(source.ownerId !== null &&
				!state.players.some((candidate) => candidate.id === source.ownerId)) ||
			!Number.isInteger(source.spaceIndex) ||
			!ASSET_TIERS.some((tier) => tier === source.tier) ||
			typeof source.mortgaged !== "boolean" ||
			sourceIndexes.has(source.spaceIndex)
		) {
			throw new RangeError("Card liquidation has invalid debt source assets");
		}
		sourceIndexes.add(source.spaceIndex);
		const sourceSpace = spaceAt(source.spaceIndex);
		if (
			!isBuyableSpace(sourceSpace) ||
			(source.mortgaged && source.tier !== 0) ||
			(sourceSpace.kind === "galaxy" && source.tier !== 0)
		) {
			throw new RangeError("Card liquidation has invalid debt source assets");
		}
		const current = assetAt(state, source.spaceIndex);
		if (source.ownerId !== player.id) {
			if (!sameAssets([source], [current])) invalid();
			continue;
		}
		if (
			current.ownerId !== player.id ||
			current.tier > source.tier ||
			(source.mortgaged && !current.mortgaged) ||
			(current.tier > 0 && current.mortgaged !== source.mortgaged)
		) {
			throw new RangeError("Card liquidation has an illegal asset mutation");
		}
	}
	if (
		sourceIndexes.size !== state.assets.length ||
		state.assets.some((asset) => !sourceIndexes.has(asset.spaceIndex))
	) {
		invalid();
	}
	for (const current of state.assets) {
		if (current.ownerId === player.id && !sourceIndexes.has(current.spaceIndex)) {
			throw new RangeError("Card liquidation changed asset ownership");
		}
	}
	const effect = cardById(continuation.cardId).effect;
	if (effect.kind !== "credits" && effect.kind !== "per-outpost" && effect.kind !== "per-galaxy") {
		throw new RangeError("Card liquidation has a non-credit effect");
	}
	const expectedBasis = creditEffectBasis({ ...state, assets: sourceAssets }, effect, player.id);
	const expectedFee = effect.amount * expectedBasis;
	replayMutations(state, player, provenance);
	if (
		continuation.provenanceHash !== liquidationIntegrityHash(state) ||
		originalFee !== expectedFee ||
		continuation.basis !== expectedBasis ||
		(state.phase.mutated === true) !== provenance.mutations.length > 0
	) {
		invalid();
	}
}
