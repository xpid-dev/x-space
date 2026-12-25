import { chooseAiAction } from "../../src/lib/engine/ai";
import { createGame } from "../../src/lib/engine/game";
import { createSeededRng } from "../../src/lib/engine/rng";
import type {
	AiProfile,
	GamePhase,
	GameState,
	Ownership,
	PendingAuction,
	PendingTrade,
	Player,
	PlayerSetup,
} from "../../src/lib/engine/types";

export function seat(profile: AiProfile | null): PlayerSetup {
	return {
		name: profile ? `${profile} pilot` : "Human",
		color: "sky",
		icon: "rocket",
		controller: profile ? "ai" : "human",
		aiProfile: profile,
	};
}

export function blankOwnership(): (Ownership | null)[] {
	return Array.from({ length: 28 }, () => null);
}

export function makeState(
	profile: AiProfile,
	options: {
		credits?: number;
		phase?: GamePhase;
		ownership?: (Ownership | null)[];
		prompt?: { spaceIndex: number; playerId: number } | null;
		heldThrusters?: string[];
		debtAmount?: number;
		pendingCardId?: string;
		pendingRoll?: [number, number];
		pendingAuction?: PendingAuction | null;
		pendingTrade?: PendingTrade | null;
	} = {},
): GameState {
	const base = createGame(2, {
		players: [seat(profile), seat(null)],
		rng: createSeededRng(99),
	});
	const credits = options.credits ?? 1500;
	const players = base.players.map(
		(player, index): Player =>
			index === 0
				? {
						...player,
						credits,
						heldThrusters: options.heldThrusters ?? [],
						inBlackHole: options.phase === "black-hole-choice",
						blackHoleTurns: 0,
					}
				: player,
	);
	const state: GameState = {
		...base,
		players,
		phase: options.phase ?? base.phase,
		ownership: options.ownership ?? blankOwnership(),
		pendingRoll: options.phase === "black-hole-choice" ? (options.pendingRoll ?? [2, 3]) : null,
		pendingPrompt: options.prompt === undefined ? { spaceIndex: 1, playerId: 0 } : options.prompt,
		debt:
			options.phase === "liquidation"
				? { amount: options.debtAmount ?? 120, creditorId: 1, reason: "rent" }
				: null,
		pendingCard:
			options.phase === "card-draw"
				? {
						cardId: options.pendingCardId ?? "cosmic-dust",
						playerId: 0,
						deck: "cosmic-anomaly",
					}
				: null,
		pendingAuction: options.pendingAuction ?? null,
		pendingTrade: options.pendingTrade ?? null,
	};
	return state;
}

export function choose(
	state: GameState,
	rng: () => number = createSeededRng(7),
): ReturnType<typeof chooseAiAction> {
	return chooseAiAction(state, rng);
}
