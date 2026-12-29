import { type AiAction, chooseAiAction } from "./ai";
import { createGame } from "./game";
import type { GameState, LandingDecision, Ownership, PlayerState } from "./types";

/**
 * Shared fixtures for the AI engine test suites (ai.test.ts + ai-auction.test.ts):
 * deterministic rng, state builders, and the decide() wrapper. Kept out of the
 * test files so each stays under the LOC ratchet; production code never
 * imports this module.
 */

import { mulberry32 } from "./match-driver";

export { mulberry32 };

export function baseState(playerCount: 2 | 4 = 2): GameState {
	return createGame(playerCount, mulberry32(12345));
}

export function setPlayer(state: GameState, index: number, patch: Partial<PlayerState>): GameState {
	const players = state.players.map((p, i) => (i === index ? { ...p, ...patch } : p));
	return { ...state, players };
}

export function own(
	state: GameState,
	spaceIndex: number,
	ownerId: string,
	patch: Partial<Ownership> = {},
): GameState {
	return {
		...state,
		ownership: {
			...state.ownership,
			[spaceIndex]: { ownerId, outposts: 0, starbase: false, mortgaged: false, ...patch },
		},
	};
}

export function withDebt(state: GameState, amount: number): GameState {
	const active = state.players[state.currentPlayerIndex];
	return {
		...state,
		pendingDebt: { playerId: active.id, creditorId: "p2", amount },
	};
}

export function asAI(state: GameState, profile: "conservative" | "aggressive"): GameState {
	return setPlayer(state, state.currentPlayerIndex, { controller: "ai", aiProfile: profile });
}

export function setSeat(
	state: GameState,
	playerId: string,
	patch: Partial<PlayerState>,
): GameState {
	const players = state.players.map((p) => (p.id === playerId ? { ...p, ...patch } : p));
	return { ...state, players };
}

export function decide(
	state: GameState,
	decision: LandingDecision | null,
	hasRolled: boolean,
	rng: () => number = mulberry32(7),
): AiAction {
	return chooseAiAction({ state, decision, hasRolled }, rng);
}
