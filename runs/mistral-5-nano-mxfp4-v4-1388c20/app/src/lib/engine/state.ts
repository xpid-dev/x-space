import { liquidationIntegrityHash } from "./debt";
import type { CardDebtMutation, DebtContinuation, Dice, GameState, Player } from "./types";

export function activePlayer(state: GameState): Player {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new RangeError("Current player does not exist");
	return player;
}

export function actingPlayer(state: GameState): Player {
	const phase = state.phase;
	const playerId =
		phase.status === "auction"
			? phase.actorId
			: phase.status === "trade"
				? phase.offer.recipientId
				: activePlayer(state).id;
	const player = state.players.find((candidate) => candidate.id === playerId);
	if (!player) throw new RangeError("Acting player does not exist");
	return player;
}

export function replacePlayer(state: GameState, player: Player): GameState {
	return {
		...state,
		players: state.players.map((candidate) => (candidate.id === player.id ? player : candidate)),
	};
}

export function awaitingEnd(state: GameState, dice: Dice): GameState {
	return {
		...state,
		cardDebtProvenance: undefined,
		phase: { status: "awaiting-end", dice, outcome: "moved" },
	};
}

export function refreshLiquidationIntegrity(state: GameState): GameState {
	if (state.phase.status !== "liquidation" || state.phase.continuation.kind !== "card")
		return state;
	const continuation = {
		...state.phase.continuation,
		provenanceHash: liquidationIntegrityHash(state),
	};
	return { ...state, phase: { ...state.phase, continuation } };
}

export function recordCardDebtMutation(state: GameState, mutation: CardDebtMutation): GameState {
	const provenance = state.cardDebtProvenance;
	if (state.phase.status !== "liquidation" || state.phase.continuation.kind !== "card") {
		return state;
	}
	if (!provenance?.mutations) {
		throw new RangeError("Card liquidation provenance is not replayable");
	}
	return {
		...state,
		cardDebtProvenance: {
			...provenance,
			mutations: [...provenance.mutations, mutation],
		},
	};
}

export function debtState(
	state: GameState,
	dice: Dice,
	spaceIndex: number,
	debt: number,
	creditorId: number | null,
	continuation: DebtContinuation,
): GameState {
	const cardDebtProvenance =
		continuation.kind === "card"
			? {
					fee: continuation.originalFee,
					sourceAssets: continuation.originalSourceAssets,
					mutations: [],
				}
			: undefined;
	const next: GameState = {
		...state,
		cardDebtProvenance,
		phase: { status: "liquidation", dice, spaceIndex, debt, creditorId, continuation },
	};
	return refreshLiquidationIntegrity(next);
}
