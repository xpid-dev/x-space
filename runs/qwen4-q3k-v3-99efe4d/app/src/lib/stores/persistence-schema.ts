import type { GameState, LandingPrompt, PlayerCount, StartOptions } from "$lib/engine/types";

/**
 * Milestone 4 persistence — the save schema leaf: storage keys, the envelope
 * shape, and the browser storage resolver. Pure module: storage is injected
 * as a `StorageLike` so unit tests run against fakes.
 *
 * This is the dependency leaf of the persistence split (schema ← validate ←
 * save lifecycle ← `persistence.ts` hub), so no module in the chain imports
 * back into it — the cycle that a naive validate/migrate split would create
 * (RFC review M8) is structurally impossible here.
 */

/**
 * Schema version key — bumping it gracefully resets incompatible saves.
 * Milestone 7: v3 adds the persisted `auction` / `pendingTrade` fields on
 * GameState; v1 and v2 saves migrate losslessly (see `migrateSaveV1/V2`).
 */
export const SAVE_VERSION = 3;
export const SAVE_KEY = `x-space/save/v${SAVE_VERSION}`;
/**
 * The Milestone 4 legacy key. v1 saves carry no seat-controller metadata;
 * `migrateSaveV1` re-stamps them losslessly through v2 into v3 (every legacy
 * seat defaults to Human). The key is removed once migrated or when proven
 * corrupt.
 */
export const LEGACY_SAVE_KEY = "x-space/save/v1";
/**
 * The Milestone 6 key. v2 saves carry seat metadata but no auction/trade
 * fields; `migrateSaveV2` re-stamps them into v3 (both negotiations default
 * to null — a v2 save could never have mid-auction or mid-trade state).
 */
export const LEGACY_V2_KEY = "x-space/save/v2";

/** The two AI turn paces. `fast` shortens the inter-action delay. */
export type AiSpeed = "normal" | "fast";

/** The two graphics modes. `classic` is the crisp CSS HUD; `enhanced` adds the canvas layer. */
export type GraphicsMode = "classic" | "enhanced";

/** Minimal storage contract (the DOM `Storage` satisfies it structurally). */
export interface StorageLike {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
}

/** The persisted match envelope. */
export interface SaveEnvelope {
	readonly v: number;
	readonly savedAt: number;
	readonly playerCount: PlayerCount;
	readonly startOptions: StartOptions | null;
	readonly state: GameState;
	readonly prompt: LandingPrompt | null;
	readonly log: readonly string[];
}

/** Resolves the browser's localStorage, or null when unavailable/denied. */
export function browserStorage(): StorageLike | null {
	try {
		const ls = (globalThis as { localStorage?: Storage }).localStorage;
		if (
			ls !== undefined &&
			typeof ls.getItem === "function" &&
			typeof ls.setItem === "function" &&
			typeof ls.removeItem === "function"
		) {
			return ls;
		}
	} catch {
		/* Private mode / denied storage: persistence degrades to no-op. */
	}
	return null;
}
