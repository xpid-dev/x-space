import { activeActorId } from "$lib/engine/actor";
import type { GameEvent, GamePhase, GameState } from "$lib/engine/types";
import type { LogTone } from "./logTypes";

/** True while an AI seat controls the active decision (human mutations locked). */
export function isAiTurnLocked(state: GameState | null): boolean {
	if (!state || state.phase === "game-over") return false;
	return state.players[activeActorId(state)]?.controller === "ai";
}

export interface ActionBridgeHost {
	getState(): GameState | null;
	isAiControlled(): boolean;
	addLog(text: string, tone: LogTone): void;
	logEvent(next: GameState, event?: GameEvent | null): void;
	logDebtCleared(previous: GameState, next: GameState): void;
	commit(next: GameState): void;
}

export interface ActionBridge {
	/** Returns the state only when its phase and AI-lock guard allow human mutations. */
	actionFor(phases: readonly GamePhase[]): GameState | null;
	addLog(text: string, tone: LogTone): void;
	logEvent(next: GameState, event?: GameEvent | null): void;
	logDebtCleared(previous: GameState, next: GameState): void;
	commit(next: GameState): void;
}

export function createActionBridge(host: ActionBridgeHost): ActionBridge {
	return {
		actionFor: (phases) => {
			const state = host.getState();
			if (!state || !phases.includes(state.phase)) return null;
			if (!host.isAiControlled() && isAiTurnLocked(state)) return null;
			return state;
		},
		addLog: (text, tone) => host.addLog(text, tone),
		logEvent: (next, event) => host.logEvent(next, event),
		logDebtCleared: (previous, next) => host.logDebtCleared(previous, next),
		commit: (next) => host.commit(next),
	};
}
