/**
 * `localStorage` persistence for the live match.
 *
 * The contract with `docs/ENGINEERING.md` is explicit: every save file carries
 * the engine's schema version and board id, and anything this module cannot
 * recognise — corrupt JSON, a save written by an older engine, or state whose
 * shape makes no sense — is *discarded*, never trusted. A bad save sends the
 * player back to the setup console, it never crashes a turn.
 *
 * Like `sfx.ts`, this file runs inside the browser layer but knows nothing
 * about Svelte: `GameSession` owns one `Persistence` and calls it after every
 * transition, so the same rules apply to a real match and to a seeded replay.
 */

import { BOARD_ID, ENGINE_SCHEMA_VERSION } from "$lib/engine/board";
import type { DeckId, GameState, Holding, Ship, TurnState } from "$lib/engine/types";

/** `localStorage` key holding the auto-saved match. */
export const SAVE_KEY = "space-monopoly:save";

/** The smallest `Storage` surface persistence needs (matches `sfx.ts`). */
export interface StorageLike {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
}

/** A private `Storage` for tests and private browsing: capped, never throws. */
export class MemoryStorage implements StorageLike {
	#items = new Map<string, string>();

	constructor(entries: readonly (readonly [string, string])[] = []) {
		for (const [key, value] of entries) this.#items.set(key, value);
	}

	getItem(key: string): string | null {
		return this.#items.get(key) ?? null;
	}

	setItem(key: string, value: string): void {
		this.#items.set(key, value);
	}

	removeItem(key: string): void {
		this.#items.delete(key);
	}
}

/** What goes into `localStorage`: the match, plus the version that wrote it. */
export interface SaveFile {
	readonly v: number;
	readonly boardId: string;
	readonly savedAt: string;
	readonly state: GameState;
}

/** The auto-save shelf: read it, rewrite it, or wipe it. All three are safe. */
export interface Persistence {
	/** The resumable match, or `null` when there is none worth trusting. */
	read(): GameState | null;
	/** Rewrite the shelf (an oversized or unreachable storage stays silent). */
	write(state: GameState): void;
	/** Drop whatever was stored (a finished match has nothing to resume). */
	clear(): void;
}

const DECK_IDS: readonly DeckId[] = ["anomaly", "transmission"];
const PHASES: readonly TurnState[] = ["awaiting-roll", "turn-resolved"];

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNum(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value);
}

function isStr(value: unknown): value is string {
	return typeof value === "string";
}

function isStrArray(value: unknown): value is readonly string[] {
	return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isHolding(value: unknown): value is Holding {
	return (
		isRecord(value) &&
		isNum(value.index) &&
		Number.isInteger(value.index) &&
		value.index >= 0 &&
		value.index < 28 &&
		isStr(value.ownerId) &&
		isNum(value.builds) &&
		typeof value.mortgaged === "boolean"
	);
}

function isShip(value: unknown): value is Ship {
	return (
		isRecord(value) &&
		isStr(value.id) &&
		isStr(value.hue) &&
		isStr(value.shipClass) &&
		isNum(value.credits) &&
		isNum(value.position) &&
		Number.isInteger(value.position) &&
		value.position >= 0 &&
		value.position < 28 &&
		typeof value.inBlackHole === "boolean" &&
		typeof value.bankrupt === "boolean" &&
		isStrArray(value.kept) &&
		(value.path === null || isRecord(value.path))
	);
}

/**
 * True when `state` has the *shape* of a `GameState` this engine can drive:
 * right schema version and board, two-to-four crews standing on legal spaces,
 * a valid seat, deeds inside the board, and two named draw piles. Anything
 * else is, by definition, not a save this build understands.
 */
export function reviveState(value: unknown): GameState | null {
	if (!isRecord(value)) return null;
	if (value.schemaVersion !== ENGINE_SCHEMA_VERSION) return null;
	if (value.boardId !== BOARD_ID) return null;

	const players = value.players;
	if (!Array.isArray(players) || players.length < 2 || players.length > 4) return null;
	if (!players.every((ship) => isShip(ship))) return null;

	if (!PHASES.includes(value.phase as TurnState)) return null;
	if (!Number.isInteger(value.currentPlayerIndex)) return null;
	if (
		(value.currentPlayerIndex as number) < 0 ||
		(value.currentPlayerIndex as number) >= players.length
	) {
		return null;
	}
	if (value.lastRoll !== null && !isRecord(value.lastRoll)) return null;
	if (!Array.isArray(value.log)) return null;
	if (!Number.isInteger(value.round) || (value.round as number) < 1) return null;
	if (!Number.isInteger(value.turn) || (value.turn as number) < 1) return null;

	const holdings = value.holdings;
	if (!Array.isArray(holdings) || !holdings.every((holding) => isHolding(holding))) {
		return null;
	}

	const decks = value.decks;
	if (!isRecord(decks)) return null;
	for (const pile of DECK_IDS) {
		const deck = decks[pile];
		if (!isRecord(deck) || !isStrArray(deck.draw) || !isStrArray(deck.discard)) return null;
	}

	if (value.lastCard !== null && !isRecord(value.lastCard)) return null;
	if (!isRecord(value.modifiers)) return null;
	if (value.decision !== null && !isRecord(value.decision)) return null;
	if (value.result !== null && !isRecord(value.result)) return null;
	if (!isRecord(value.settings)) return null;

	return value as unknown as GameState;
}

/** Unwrap a stored `SaveFile`, trusting nothing it claims about itself. */
export function reviveSave(json: string): GameState | null {
	try {
		const file: unknown = JSON.parse(json);
		if (!isRecord(file)) return null;
		if (file.v !== ENGINE_SCHEMA_VERSION || file.boardId !== BOARD_ID) return null;
		return reviveState(file.state);
	} catch {
		// Truncated JSON from a tab that died mid-save is a normal Wednesday.
		return null;
	}
}

/** The browser's `localStorage`, when there is one that actually answers. */
export function liveStorage(): StorageLike | undefined {
	try {
		const storage = (globalThis as { localStorage?: StorageLike }).localStorage;
		return storage !== undefined && typeof storage.getItem === "function" ? storage : undefined;
	} catch {
		return undefined;
	}
}

/**
 * A persistence shelf over one `Storage`. With no `Storage` (private
 * browsing, a headless test runner) every method degrades to a safe no-op.
 */
export function createPersistence(storage: StorageLike | undefined): Persistence {
	return {
		read(): GameState | null {
			if (storage === undefined) return null;
			let raw: string | null = null;
			try {
				raw = storage.getItem(SAVE_KEY);
			} catch {
				return null;
			}
			if (raw === null) return null;

			const state = reviveSave(raw);
			if (state === null) {
				// A save this engine cannot drive is poison: drop it immediately
				// so a reload never has to re-audit the same junk.
				try {
					storage.removeItem(SAVE_KEY);
				} catch {
					// Nothing else to do about a storage that also refuses deletes.
				}
				return null;
			}
			return state;
		},

		write(state: GameState): void {
			if (storage === undefined) return;
			try {
				const file: SaveFile = {
					v: ENGINE_SCHEMA_VERSION,
					boardId: BOARD_ID,
					savedAt: new Date().toISOString(),
					state,
				};
				storage.setItem(SAVE_KEY, JSON.stringify(file));
			} catch {
				// A private window or a full quota is not a reason to die
				// mid-turn; the next transition will simply try again.
			}
		},

		clear(): void {
			try {
				storage?.removeItem(SAVE_KEY);
			} catch {
				// See `write`.
			}
		},
	};
}

/** The page-wide shelf the real session writes to (lazily, so tests stay pure). */
let shelf: Persistence | undefined;

/** The auto-save shelf for this browser (a no-op shelf when there is no storage). */
export function defaultPersistence(): Persistence {
	shelf ??= createPersistence(liveStorage());
	return shelf;
}
