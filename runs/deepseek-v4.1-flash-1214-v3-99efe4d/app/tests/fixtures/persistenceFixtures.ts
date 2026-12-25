import { cardsForDeck } from "../../src/lib/engine/cards";
import { createGame } from "../../src/lib/engine/game";
import { createSeededRng } from "../../src/lib/engine/rng";
import type { GamePhase, GameState, Ownership } from "../../src/lib/engine/types";
import type { StorageLike } from "../../src/lib/stores/persistence";

export function memoryStorage(initial: Record<string, string> = {}) {
	const data = new Map<string, string>(Object.entries(initial));
	const storage: StorageLike & { data: Map<string, string> } = {
		data,
		getItem: (key) => data.get(key) ?? null,
		setItem: (key, value) => {
			data.set(key, value);
		},
		removeItem: (key) => {
			data.delete(key);
		},
	};
	return storage;
}

export function baseState(): GameState {
	return createGame(2, { rng: createSeededRng(11) });
}

export function phaseState(phase: GamePhase): GameState {
	const base = baseState();
	const card = cardsForDeck("cosmic-anomaly")[0];
	if (!card) throw new Error("expected a cosmic-anomaly card");
	const ownership: (Ownership | null)[] = base.ownership.map(() => null);

	switch (phase) {
		case "awaiting-roll":
			return base;
		case "awaiting-end-turn":
			return { ...base, phase, lastRoll: [2, 3] };
		case "black-hole-choice":
			return {
				...base,
				phase,
				lastRoll: [2, 3],
				pendingRoll: [2, 3],
				players: base.players.map((player, index) =>
					index === 0 ? { ...player, inBlackHole: true, blackHoleTurns: 0 } : player,
				),
			};
		case "buy-decision":
			return {
				...base,
				phase,
				pendingPrompt: { spaceIndex: 1, playerId: 0 },
			};
		case "upgrade-decision":
			ownership[1] = { ownerId: 0, level: 1, mortgaged: false };
			return {
				...base,
				phase,
				ownership,
				pendingPrompt: { spaceIndex: 1, playerId: 0 },
			};
		case "takeover-decision":
			ownership[1] = { ownerId: 1, level: 0, mortgaged: false };
			return {
				...base,
				phase,
				ownership,
				pendingPrompt: { spaceIndex: 1, playerId: 0 },
			};
		case "card-draw":
			return {
				...base,
				phase,
				pendingCard: { cardId: card.id, playerId: 0, deck: "cosmic-anomaly" },
			};
		case "liquidation":
			return {
				...base,
				phase,
				debt: { amount: 120, creditorId: 1, reason: "rent" },
				players: base.players.map((player, index) =>
					index === 0 ? { ...player, credits: 20 } : player,
				),
			};
		case "auction":
			return {
				...base,
				phase,
				pendingAuction: {
					spaceIndex: 2,
					triggerPlayerId: 0,
					bidderIds: [1],
					droppedIds: [],
					currentBidderId: 1,
					highBidderId: null,
					currentBid: 0,
					minIncrement: 3,
				},
			};
		case "trade-review":
			return {
				...base,
				phase,
				pendingTrade: {
					proposerId: 0,
					recipientId: 1,
					resumePhase: "awaiting-roll",
					offer: {
						creditsFromProposer: 50,
						creditsFromRecipient: 0,
						spacesFromProposer: [],
						spacesFromRecipient: [],
						thrusterIdsFromProposer: [],
						thrusterIdsFromRecipient: [],
					},
				},
			};
		case "game-over":
			return {
				...base,
				phase,
				winnerId: 0,
				victoryReason: "elimination",
				players: base.players.map((player, index) =>
					index === 1 ? { ...player, active: false, bankrupt: true, credits: 0 } : player,
				),
			};
	}
}

export const ALL_PHASES: readonly GamePhase[] = [
	"awaiting-roll",
	"awaiting-end-turn",
	"black-hole-choice",
	"buy-decision",
	"upgrade-decision",
	"takeover-decision",
	"card-draw",
	"liquidation",
	"auction",
	"trade-review",
	"game-over",
];
