/**
 * Shared fixtures for the AI decision-layer test suites.
 *
 * Houses the crafted-state builders (`craftedState` / `withPlayer` / `spaceAt`)
 * and the seat constants so ai.test.ts and ai-blackhole-escape.test.ts can
 * share them — kept out of the test files so each suite stays under the
 * max-file-loc ratchet ceiling.
 */

import { anchorAiMemory, type SeatConfig } from "./ai";
import { BOARD_INDEX_MAP } from "./board";
import { createGame } from "./game";
import type { GameState, MoveRecord, PlayerCount, SpaceOwnership } from "./types";

/** Look up a space by index, throwing on unknown ids. */
export function spaceAt(index: number) {
	const space = BOARD_INDEX_MAP.get(index);
	if (!space) throw new Error(`unknown space ${index}`);
	return space;
}

/** Build a crafted state with a landed (roll 7) move on `landedOn`. */
export function craftedState(
	credits: number[],
	ownership: Record<number, SpaceOwnership>,
	landedOn: number,
	overrides: Partial<GameState> = {},
): GameState {
	const base = createGame(credits.length as PlayerCount, { credits });
	const move: MoveRecord = {
		player: 0,
		from: 0,
		to: landedOn,
		path: [landedOn],
		earthCredits: 0,
		roll: 7,
		dice: [3, 4],
		landedOn,
		warped: false,
		trapped: false,
	};
	return { ...base, currentPlayerIndex: 0, ownership, lastMove: move, ...overrides };
}

/** The active player, replaced with options (typed). */
export function withPlayer(
	state: GameState,
	patch: Partial<GameState["players"][number]>,
): GameState {
	return {
		...state,
		players: state.players.map((p, i) => (i === state.currentPlayerIndex ? { ...p, ...patch } : p)),
	};
}

export const AI_AGGRO: SeatConfig = { kind: "ai", profile: "aggressive" };
export const AI_CONS: SeatConfig = { kind: "ai", profile: "conservative" };
export const HUMAN: SeatConfig = { kind: "human" };

/** Anchor a memory to the current state (a fresh turn anchors to lastMove). */
export const anchored = (state: GameState) => anchorAiMemory(state);
