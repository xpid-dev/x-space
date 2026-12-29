import type { AssetState, DebtContinuation, GameState } from "./types";

type CardContinuation = Extract<DebtContinuation, { kind: "card" }>;

function hashPayload(payload: string): string {
	let hash = 2166136261;
	for (let index = 0; index < payload.length; index += 1) {
		hash ^= payload.charCodeAt(index);
		hash = Math.imul(hash, 16777619);
	}
	return (hash >>> 0).toString(16).padStart(8, "0");
}

function sortedAssets(assets: readonly AssetState[]) {
	return [...assets]
		.sort((first, second) => first.spaceIndex - second.spaceIndex)
		.map((asset) => ({
			spaceIndex: asset.spaceIndex,
			ownerId: asset.ownerId,
			tier: asset.tier,
			mortgaged: asset.mortgaged,
		}));
}

export function liquidationIntegrityHash(state: GameState): string {
	const phase = state.phase;
	if (phase.status !== "liquidation" || phase.continuation.kind !== "card") {
		throw new RangeError("Integrity hash requires card liquidation");
	}
	const continuation: CardContinuation = phase.continuation;
	const cardDebtProvenance = state.cardDebtProvenance;
	if (!cardDebtProvenance || !Array.isArray(cardDebtProvenance.sourceAssets)) {
		throw new RangeError("Integrity hash requires canonical card provenance");
	}
	const payload = JSON.stringify({
		currentPlayerIndex: state.currentPlayerIndex,
		cardDebtProvenance: {
			fee: cardDebtProvenance.fee,
			sourceAssets: sortedAssets(cardDebtProvenance.sourceAssets),
			...(cardDebtProvenance.mutations === undefined
				? {}
				: { mutations: cardDebtProvenance.mutations }),
		},
		players: state.players.map((player) => ({
			id: player.id,
			name: player.name,
			color: player.color,
			icon: player.icon,
			position: player.position,
			inBlackHole: player.inBlackHole,
			blackHoleTurns: player.blackHoleTurns,
			bankrupt: player.bankrupt,
			heldCards: [...player.heldCards].sort(),
		})),
		assets: sortedAssets(state.assets),
		decks: (["cosmic-anomaly", "subspace-transmission"] as const).map((kind) => ({
			kind,
			draw: [...state.decks[kind].draw],
			discard: [...state.decks[kind].discard],
			nextDrawId: state.decks[kind].nextDrawId,
		})),
		modifiers: {
			quickStart: state.modifiers.quickStart,
			turnLimit: state.modifiers.turnLimit,
			hostileTakeover: state.modifiers.hostileTakeover,
		},
		round: state.round,
		phase: {
			dice: [...phase.dice],
			spaceIndex: phase.spaceIndex,
			debt: phase.debt,
			creditorId: phase.creditorId,
			mutated: phase.mutated === true,
			continuation: {
				cardId: continuation.cardId,
				drawId: continuation.drawId,
				fee: continuation.fee,
				basis: continuation.basis,
				sourceAssets: sortedAssets(continuation.sourceAssets),
			},
		},
	});
	return hashPayload(payload);
}
