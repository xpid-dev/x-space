/**
 * `localStorage` persistence for Space Monopoly (Milestone 4).
 *
 * Rules of the seam:
 * - The whole `GameState` is JSON-safe (plain arrays/records only), so a save
 *   is `JSON.stringify`-able as-is. One save slot, versioned by
 *   `SAVE_SCHEMA_VERSION`: the app's schema version lives in BOTH the storage
 *   key and the payload, so a build that reshapes `GameState` can never
 *   restore a pre-rework snapshot — it gracefully resets instead.
 * - Every read validates the decoded shape before the UI may trust it;
 *   corrupt or version-mismatched payloads are deleted, never restored.
 * - Everything is written against a `StorageLike` interface (and wrapped in
 *   try/catch) so the layer is unit-testable in a headless environment and
 *   cannot crash the page when `localStorage` is full or disabled.
 */

import { CARD_BY_ID } from "$lib/engine/cards";
import type { Dice } from "$lib/engine/game";
import type { GameState, PropertyState } from "$lib/engine/types";

/* --------------------------------- the seam ---------------------------------- */

/** The minimal storage contract (browser `localStorage` is StorageLike). */
export interface StorageLike {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
}

/** Bump this whenever the `GameState` shape changes (docs/ENGINEERING.md §5). */
export const SAVE_SCHEMA_VERSION = 5;

/** The single autosave slot — versioned key + versioned payload. */
export const SAVE_KEY = `space-monopoly.save.v${SAVE_SCHEMA_VERSION}`;

/** What lives inside the slot. */
export interface SaveFile {
	readonly version: number;
	readonly savedAt: number;
	readonly game: GameState;
}

/** The browser's localStorage, behind the StorageLike seam (null when absent). */
export function defaultStorage(): StorageLike | null {
	try {
		const ls = (globalThis as { localStorage?: StorageLike }).localStorage;
		if (!ls || typeof ls.getItem !== "function" || typeof ls.setItem !== "function") {
			return null;
		}
		return {
			getItem: (k) => ls.getItem(k),
			setItem: (k, v) => ls.setItem(k, v),
			removeItem: (k) => ls.removeItem(k),
		};
	} catch {
		return null;
	}
}

/* -------------------------------- validation --------------------------------- */

const isInt = (v: unknown, min: number, max: number): v is number =>
	typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

const isStr = (v: unknown): v is string => typeof v === "string";

const isBool = (v: unknown): v is boolean => typeof v === "boolean";

const isStrArray = (v: unknown): v is string[] => Array.isArray(v) && v.every(isStr);

const isDice = (v: unknown): v is Dice =>
	Array.isArray(v) && v.length === 2 && v.every((f) => isInt(f, 1, 6));

const MOVE_KINDS: readonly string[] = ["move", "trapped", "escape", "held"];
const LOG_TONES: readonly string[] = ["info", "gain", "warp", "danger"];

/**
 * Deep structural validation for a decoded `GameState`. Any doubt ⇒ null:
 * a payload that could crash (or confuse) the UI is exactly what the
 * auto-reset path is for. Player ids must be exactly `p0…p<n-1>` — `createGame`
 * only ever mints that roster, and the UI (tokens, pips, log tones) keys off
 * those ids, so anything else is treated as a corrupted save.
 */
export function validateGame(value: unknown): GameState | null {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
	const g = value as Record<string, unknown>;
	if (!Array.isArray(g.players) || g.players.length < 2 || g.players.length > 4) return null;
	if (!validatePlayers(g.players)) return null;
	if (!validateDecks(g.decks)) return null;
	if (!validateProperties(g.properties, g.players)) return null;
	if (!validatePrompt(g.prompt, g.players)) return null;
	if (!validateLog(g.log, g.nextLogId)) return null;
	if (!validateLastMove(g.lastMove, g.players)) return null;
	if (!isInt(g.turn, 1, Number.MAX_SAFE_INTEGER)) return null;
	if (!validateTurnsTaken(g.turnsTaken, g.players)) return null;
	const modifiers = g.modifiers;
	if (
		typeof modifiers !== "object" ||
		modifiers === null ||
		![
			(modifiers as Record<string, unknown>).quickStart,
			(modifiers as Record<string, unknown>).turnLimit,
			(modifiers as Record<string, unknown>).hostileTakeover,
		].every(isBool)
	) {
		return null;
	}
	if (g.phase !== "roll" && g.phase !== "action") return null;
	if (g.dice !== null && !isDice(g.dice)) return null;
	if (!isInt(g.currentPlayerIndex, 0, g.players.length - 1)) return null;
	return value as GameState;
}

function validatePlayers(players: unknown[]): boolean {
	const ids = new Set<string>();
	for (const p of players) {
		if (typeof p !== "object" || p === null) return false;
		const pl = p as Record<string, unknown>;
		if (!isStr(pl.id) || !isStr(pl.name) || !isStr(pl.color) || !isStr(pl.icon)) return false;
		if (!isNum(pl.credits)) return false;
		if (!isInt(pl.position, 0, 27)) return false;
		if (!isBool(pl.inBlackHole) || !isInt(pl.blackHoleTurns, 0, 8) || !isBool(pl.bankrupt)) {
			return false;
		}
		if (!Array.isArray(pl.hand) || pl.hand.some((id) => !isStr(id) || !(id in CARD_BY_ID))) {
			return false;
		}
		ids.add(pl.id);
	}
	// Every crew eliminated at once is impossible in a playable state — and a
	// roster with duplicate ids would strand two tokens on one identity.
	const eliminated = players.filter((p) => (p as { bankrupt: boolean }).bankrupt).length;
	return eliminated < players.length && ids.size === players.length;
}

function validateDecks(decks: unknown): boolean {
	if (typeof decks !== "object" || decks === null) return false;
	const d = decks as Record<string, unknown>;
	for (const deckId of ["anomaly", "transmission"] as const) {
		const pile = d[deckId];
		if (typeof pile !== "object" || pile === null) return false;
		const { draw, discard } = pile as Record<string, unknown>;
		if (!isStrArray(draw) || !isStrArray(discard)) return false;
		if ([...draw, ...discard].some((id) => !(id in CARD_BY_ID))) return false;
	}
	return true;
}

function validateProperties(properties: unknown, players: unknown[]): boolean {
	if (typeof properties !== "object" || properties === null) return false;
	const ids = new Set((players as { id: string }[]).map((p) => p.id));
	for (const [key, rec] of Object.entries(properties as Record<string, PropertyState>)) {
		const index = Number(key);
		if (!Number.isInteger(index) || index < 0 || index > 27) return false;
		if (
			typeof rec !== "object" ||
			rec === null ||
			!ids.has(rec.ownerId) ||
			!isBool(rec.mortgaged) ||
			!isInt(rec.buildings, 0, 4)
		) {
			return false;
		}
	}
	return true;
}

function validatePrompt(prompt: unknown, players: unknown[]): boolean {
	if (prompt === null) return true;
	if (typeof prompt !== "object" || prompt === null) return false;
	const p = prompt as Record<string, unknown>;
	const ids = new Set((players as { id: string }[]).map((pl) => pl.id));
	if (!isStr(p.playerId) || !ids.has(p.playerId)) return false;
	switch (p.kind) {
		case "buy":
		case "build":
			return isInt(p.spaceIndex, 0, 27);
		case "takeover":
			return isInt(p.spaceIndex, 0, 27);
		case "card":
			return (
				isInt(p.spaceIndex, 0, 27) &&
				(p.deck === "anomaly" || p.deck === "transmission") &&
				isStr(p.cardId) &&
				p.cardId in CARD_BY_ID
			);
		case "liquidate":
			return (
				isNum(p.debt) && (p.creditorId === null || (isStr(p.creditorId) && ids.has(p.creditorId)))
			);
		default:
			return false;
	}
}

function validateLog(log: unknown, nextLogId: unknown): boolean {
	if (!Array.isArray(log) || log.length > 64 || !isInt(nextLogId, 1, Number.MAX_SAFE_INTEGER)) {
		return false;
	}
	return log.every((entry) => {
		if (typeof entry !== "object" || entry === null) return false;
		const e = entry as Record<string, unknown>;
		return (
			isInt(e.id, 1, Number.MAX_SAFE_INTEGER) &&
			isStr(e.playerId) &&
			isStr(e.text) &&
			typeof e.tone === "string" &&
			LOG_TONES.includes(e.tone)
		);
	});
}

function validateLastMove(move: unknown, players: unknown[]): boolean {
	if (move === null) return true;
	if (typeof move !== "object" || move === null) return false;
	const m = move as Record<string, unknown>;
	const ids = new Set((players as { id: string }[]).map((p) => p.id));
	return (
		isStr(m.playerId) &&
		ids.has(m.playerId) &&
		isDice(m.dice) &&
		typeof m.kind === "string" &&
		MOVE_KINDS.includes(m.kind) &&
		// `grant` (Mission-Grant credits paid) is part of the v5 payload shape —
		// the flyby badge renders straight from it, so a stale shape must reset.
		isNum(m.grant) &&
		m.grant >= 0 &&
		Array.isArray(m.path) &&
		m.path.every((i) => isInt(i, 0, 27)) &&
		m.path.length <= 40
	);
}

function validateTurnsTaken(taken: unknown, players: unknown[]): boolean {
	if (typeof taken !== "object" || taken === null) return false;
	const ids = new Set((players as { id: string }[]).map((p) => p.id));
	return Object.entries(taken as Record<string, unknown>).every(
		([id, count]) => ids.has(id) && isInt(count, 0, 100_000),
	);
}

/* ------------------------------ load & autosave ----------------------------- */

/**
 * Read + validate the autosave slot. Returns null (and DELETES the slot) for
 * anything unusable: unparseable JSON, a foreign schema version, or a payload
 * that fails structural validation — the page must open on a fresh Setup
 * screen instead of trusting (or replaying) a broken snapshot.
 */
export function loadSave(storage: StorageLike | null): SaveFile | null {
	if (storage === null) return null;
	let raw: string | null = null;
	try {
		raw = storage.getItem(SAVE_KEY);
	} catch {
		return null;
	}
	if (raw === null) return null;
	const reject = (): null => {
		try {
			storage.removeItem(SAVE_KEY);
		} catch {
			/* storage may be read-only — the page still starts fresh */
		}
		return null;
	};
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		return reject();
	}
	if (typeof parsed !== "object" || parsed === null) return reject();
	const file = parsed as Partial<SaveFile>;
	if (file.version !== SAVE_SCHEMA_VERSION || !isNum(file.savedAt)) return reject();
	const game = validateGame(file.game);
	if (game === null) return reject();
	return { version: file.version, savedAt: file.savedAt, game };
}

/** Write the autosave slot. A quota/private-mode throw is swallowed, never thrown. */
export function writeSave(storage: StorageLike | null, game: GameState | null): void {
	if (storage === null) return;
	try {
		if (game === null) storage.removeItem(SAVE_KEY);
		else
			storage.setItem(
				SAVE_KEY,
				JSON.stringify({ version: SAVE_SCHEMA_VERSION, savedAt: Date.now(), game }),
			);
	} catch {
		/* a full disk must never interrupt a turn */
	}
}
