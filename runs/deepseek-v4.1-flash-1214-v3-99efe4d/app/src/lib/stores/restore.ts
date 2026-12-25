import { activeActorId } from "$lib/engine/actor";
import type { GameState } from "$lib/engine/types";
import type { LogEntry } from "./log";
import { LOG_LIMIT, type SavePayload } from "./persistence";
import type { LastGameConfig } from "./storeTypes";

export interface ResumeSummary {
	round: number;
	playerCount: number;
	activeName: string;
	savedAt: number;
}

export function summarizeSaved(saved: SavePayload | null): ResumeSummary | null {
	if (!saved) return null;
	const active = saved.state.players[activeActorId(saved.state)];
	return {
		round: saved.state.round,
		playerCount: saved.state.players.length,
		activeName: active?.name ?? "Commander",
		savedAt: saved.savedAt,
	};
}

export function configFromState(state: GameState): LastGameConfig {
	return {
		count: state.players.length as 2 | 3 | 4,
		players: state.players.map((player) => ({
			name: player.name,
			color: player.color,
			icon: player.icon,
			controller: player.controller,
			aiProfile: player.aiProfile,
		})),
		modifiers: state.modifiers,
	};
}

export function deriveConfig(state: GameState): LastGameConfig | null {
	if (state.players.length < 2 || state.players.length > 4) return null;
	return configFromState(state);
}

export interface RestoredSession {
	state: GameState;
	lastConfig: LastGameConfig | null;
	log: LogEntry[];
}

/** Restores a validated save, renumbering log ids so nothing can collide. */
export function restoreSession(saved: SavePayload): RestoredSession {
	const renumbered = saved.log.slice(-LOG_LIMIT).map((entry, index) => ({
		...entry,
		id: index + 1,
	}));
	return {
		state: saved.state,
		lastConfig: saved.lastConfig ?? deriveConfig(saved.state),
		log: renumbered,
	};
}
