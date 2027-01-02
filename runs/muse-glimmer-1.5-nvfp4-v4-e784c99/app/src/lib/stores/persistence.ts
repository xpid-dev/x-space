import type { GameState } from "$lib/engine/types";
import { isRecord } from "./guards";
import { isValidGameState } from "./persistenceValidation";

export const SAVE_KEY = "x-space:save:v1";
export const MUTE_KEY = "x-space:mute:v1";
export const GRAPHICS_KEY = "x-space:graphics:v1";
export type GraphicsMode = "classic" | "enhanced";
export const AI_SPEED_KEY = "x-space:ai-speed:v1";
export type AiSpeed = "normal" | "fast";
export const SAVE_VERSION = 3;

export interface StorageLike {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
}

function defaultStorage(): StorageLike | null {
	try {
		return typeof window !== "undefined" ? window.localStorage : null;
	} catch {
		return null;
	}
}

function resolveStorage(storage?: StorageLike): StorageLike | null {
	return storage ?? defaultStorage();
}

/** Persist a non-gameOver state. Never throws (quota/security errors are swallowed). */
export function saveGame(state: GameState, storage?: StorageLike): void {
	const store = resolveStorage(storage);
	if (!store) return;
	try {
		store.setItem(SAVE_KEY, JSON.stringify({ version: SAVE_VERSION, state }));
	} catch {
		// Quota/security errors must not break the store; treat as unsaved.
		return;
	}
}

/** Load and validate a saved game. Corrupt/incompatible saves return null and the key is removed. */
export function loadGame(storage?: StorageLike): GameState | null {
	const store = resolveStorage(storage);
	if (!store) return null;
	let raw: string | null;
	try {
		raw = store.getItem(SAVE_KEY);
	} catch {
		return null;
	}
	if (!raw) return null;
	const reject = (): null => {
		try {
			store.removeItem(SAVE_KEY);
		} catch {
			// Removal failed; still report no save rather than throwing.
			return null;
		}
		return null;
	};
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		return reject();
	}
	if (!isRecord(parsed)) return reject();
	if (parsed.version === 1 && isValidGameState(parsed.state, true)) {
		// Lossless v1 -> v3: every legacy seat defaults to Human, no pending trade.
		return migrateV1State(parsed.state);
	}
	if (parsed.version === 2 && isValidGameState(parsed.state, false, false)) {
		// Lossless v2 -> v3: v2 saves predate trade offers.
		return migrateV2State(parsed.state);
	}
	if (parsed.version === SAVE_VERSION && isValidGameState(parsed.state)) {
		return parsed.state;
	}
	return reject();
}

/** Pure v1 -> v3 migration: default every seat to Human, keep all progress. */
export function migrateV1State(state: GameState): GameState {
	return {
		...state,
		players: state.players.map((p) => ({ ...p, controller: "human" as const, aiProfile: null })),
		pendingTrade: null,
	};
}

/** Pure v2 -> v3 migration: v2 saves predate trade offers. */
export function migrateV2State(state: GameState): GameState {
	return { ...state, pendingTrade: null };
}

export function clearSave(storage?: StorageLike): void {
	const store = resolveStorage(storage);
	if (!store) return;
	try {
		store.removeItem(SAVE_KEY);
	} catch {
		// Storage unavailable; nothing further to do.
		return;
	}
}

export function loadAiSpeed(storage?: StorageLike): AiSpeed {
	const store = resolveStorage(storage);
	if (!store) return "normal";
	try {
		const raw = store.getItem(AI_SPEED_KEY);
		if (raw === "normal" || raw === "fast") return raw;
		if (raw !== null) store.removeItem(AI_SPEED_KEY);
		return "normal";
	} catch {
		return "normal";
	}
}

export function saveAiSpeed(speed: AiSpeed, storage?: StorageLike): void {
	const store = resolveStorage(storage);
	if (!store) return;
	try {
		store.setItem(AI_SPEED_KEY, speed);
	} catch {
		return;
	}
}

export function loadMuted(storage?: StorageLike): boolean {
	const store = resolveStorage(storage);
	if (!store) return false;
	try {
		return store.getItem(MUTE_KEY) === "1";
	} catch {
		return false;
	}
}

/** Persisted graphics preference ("classic"|"enhanced"). Invalid/missing => null. */
export function loadGraphics(storage?: StorageLike): GraphicsMode | null {
	const store = resolveStorage(storage);
	if (!store) return null;
	try {
		const raw = store.getItem(GRAPHICS_KEY);
		if (raw === "classic" || raw === "enhanced") return raw;
		if (raw !== null) store.removeItem(GRAPHICS_KEY);
		return null;
	} catch {
		return null;
	}
}

export function saveGraphics(mode: GraphicsMode, storage?: StorageLike): void {
	const store = resolveStorage(storage);
	if (!store) return;
	try {
		store.setItem(GRAPHICS_KEY, mode);
	} catch {
		return;
	}
}

export function saveMuted(muted: boolean, storage?: StorageLike): void {
	const store = resolveStorage(storage);
	if (!store) return;
	try {
		store.setItem(MUTE_KEY, muted ? "1" : "0");
	} catch {
		// Storage unavailable; mute still applies for this session.
		return;
	}
}
