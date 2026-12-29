import type { CardId, Dice, GameState } from "$lib/engine/types";

export type { StorageLike } from "./storage";

export const SAVE_SCHEMA_VERSION = 3 as const;

export interface ControllerSession {
	readonly activity: readonly string[];
	readonly dice?: { readonly queue: readonly Dice[]; readonly strict: boolean };
	readonly cards?: readonly CardId[];
}

export interface SaveEnvelope {
	readonly schemaVersion: typeof SAVE_SCHEMA_VERSION;
	readonly state: GameState;
	readonly session?: ControllerSession;
}

export type LoadResult =
	| { readonly status: "empty" }
	| { readonly status: "ready"; readonly save: SaveEnvelope }
	| { readonly status: "invalid"; readonly reason: "corrupt" | "incompatible" };
