import { afterEach, describe, expect, it, vi } from "vitest";
import { createGame, rollDiceAndMove } from "$lib/engine/game";
import type { GameState } from "$lib/engine/types";
import {
	loadAiSpeed,
	loadGraphicsMode,
	loadMuted,
	loadSnapshot,
	parseSave,
	SAVE_SCHEMA,
	writeAiSpeed,
	writeGraphicsMode,
	writeMuted,
} from "./persistence";

/** Deterministic PRNG (same shape as the balance suite's seed generator). */
function mulberry32(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a += 0x6d2b79f5;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function playedGame(seed: number): GameState {
	const rng = mulberry32(seed);
	let state = createGame(2, rng);
	state = rollDiceAndMove(state, [3, 4]).state;
	return state;
}

function envelope(state: GameState, patch: Record<string, unknown> = {}): string {
	return JSON.stringify({
		schema: SAVE_SCHEMA,
		savedAt: 123,
		state,
		hasRolled: false,
		decision: null,
		trade: null, // v3 envelope-level slot (required key)
		...patch,
	});
}

afterEach(() => {
	vi.unstubAllGlobals();
});

/** Stub window.localStorage over a Map; returns the backing store for fixtures. */
function stubStorage(): Map<string, string> {
	const backing = new Map<string, string>();
	vi.stubGlobal("window", {
		localStorage: {
			getItem: (k: string) => backing.get(k) ?? null,
			setItem: (k: string, v: string) => {
				backing.set(k, v);
			},
			removeItem: (k: string) => {
				backing.delete(k);
			},
		},
	});
	return backing;
}

/**
 * Concrete legacy v1 envelope (the exact shape M5 autosave wrote): schema 1,
 * seat records WITHOUT controller/aiProfile, stringified numeric ownership
 * keys, a pending buy prompt. The migration must resume every seat as Human
 * on the conservative baseline and pass everything else through verbatim.
 */
const LEGACY_V1_SAVE = JSON.stringify({
	schema: 1,
	savedAt: 1700000000000,
	state: {
		players: [
			{
				id: "p1",
				name: "Nova",
				colorIndex: 0,
				iconIndex: 0,
				pos: 8,
				credits: 1320,
				inBlackHole: false,
				blackHoleTurns: 0,
				bankrupt: false,
				heldCards: [],
			},
			{
				id: "p2",
				name: "Orion",
				colorIndex: 1,
				iconIndex: 1,
				pos: 12,
				credits: 1260,
				inBlackHole: false,
				blackHoleTurns: 0,
				bankrupt: false,
				heldCards: ["transmission-escape-thrusters"],
			},
		],
		currentPlayerIndex: 0,
		dice: [5, 3],
		turnCount: 3,
		ownership: { "8": { ownerId: "p1", outposts: 1, starbase: false, mortgaged: false } },
		pendingDebt: null,
		winnerId: null,
		endReason: null,
		modifiers: { quickStart: false, turnLimit: false, hostileTakeover: false },
		decks: {
			anomaly: { draw: ["anomaly-hyperjump", "anomaly-solar-flare"], discard: [] },
			transmission: { draw: ["transmission-research-grant"], discard: [] },
		},
		round: 1,
	},
	hasRolled: true,
	decision: { kind: "buy", spaceIndex: 12 },
});

describe("parseSave", () => {
	it("round-trips a real played state with numeric ownership keys", () => {
		const state = playedGame(7);
		// ownership starts empty; grant one record to prove key normalization.
		const owned: GameState = {
			...state,
			ownership: { 5: { ownerId: "p1", outposts: 1, starbase: false, mortgaged: false } },
		};
		const parsed = parseSave(envelope(owned));
		expect(parsed).not.toBeNull();
		expect(parsed?.state).toEqual(owned);
		// Numeric keys must survive as numbers (JSON stringified them).
		expect(Object.keys(parsed?.state.ownership ?? {})).toEqual(["5"]);
		expect(typeof Object.keys(parsed?.state.ownership ?? {})[0]).toBe("string"); // JSON layer
	});

	it("rejects truncated JSON, wrong schema, and non-objects", () => {
		expect(parseSave("{not json")).toBeNull();
		expect(parseSave("null")).toBeNull();
		expect(parseSave("[]")).toBeNull();
		expect(parseSave(envelope(playedGame(1), { schema: 0 }))).toBeNull();
		expect(parseSave(envelope(playedGame(1), { schema: SAVE_SCHEMA + 1 }))).toBeNull();
	});

	it("rejects bad crew sizes and out-of-range positions", () => {
		const state = playedGame(2);
		expect(parseSave(envelope({ ...state, players: state.players.slice(0, 1) }))).toBeNull();
		expect(
			parseSave(envelope({ ...state, players: [...state.players, ...state.players] })),
		).toBeNull();
		expect(
			parseSave(
				envelope({
					...state,
					players: state.players.map((p, i) => (i === 0 ? { ...p, pos: 28 } : p)),
				}),
			),
		).toBeNull();
	});

	it("rejects hand-edited numbers: string credits, NaN-ish, negative", () => {
		const state = playedGame(3);
		const patchCredits = (credits: unknown): string =>
			JSON.stringify({
				schema: SAVE_SCHEMA,
				state: {
					...state,
					players: state.players.map((p, i) => (i === 0 ? { ...p, credits } : p)),
				},
				hasRolled: false,
				decision: null,
			});
		expect(parseSave(patchCredits("1500"))).toBeNull();
		expect(parseSave(patchCredits(-5))).toBeNull();
	});

	it("rejects dangling owner ids and unknown card ids", () => {
		const state = playedGame(4);
		const dangling: GameState = {
			...state,
			ownership: { 1: { ownerId: "p9", outposts: 0, starbase: false, mortgaged: false } },
		};
		expect(parseSave(envelope(dangling))).toBeNull();
		const badDeck = {
			...state,
			decks: {
				anomaly: { draw: ["anomaly-not-a-card"], discard: [] },
				transmission: { draw: [], discard: [] },
			},
		};
		expect(parseSave(envelope(badDeck))).toBeNull();
		const wrongDeck: GameState = {
			...state,
			decks: {
				anomaly: { draw: ["transmission-supply-drop"], discard: [] },
				transmission: { draw: [], discard: [] },
			},
		};
		expect(parseSave(envelope(wrongDeck))).toBeNull();
	});

	it("rejects terminal (finished) matches — game over is not resumable", () => {
		const state = playedGame(5);
		const finished: GameState = { ...state, winnerId: "p1", endReason: "elimination" };
		expect(parseSave(envelope(finished))).toBeNull();
		const turnLimitWithoutModifier: GameState = {
			...state,
			winnerId: "p1",
			endReason: "turn-limit",
		};
		expect(parseSave(envelope(turnLimitWithoutModifier))).toBeNull();
	});

	it("rejects corrupt view prompts and pending debt shapes", () => {
		const state = playedGame(6);
		expect(parseSave(envelope(state, { hasRolled: "yes" }))).toBeNull();
		expect(parseSave(envelope(state, { decision: { kind: "buy", spaceIndex: 99 } }))).toBeNull();
		expect(parseSave(envelope(state, { decision: { kind: "warp" } }))).toBeNull();
		expect(
			parseSave(
				envelope({ ...state, pendingDebt: { playerId: "p1", creditorId: null, amount: -3 } }),
			),
		).toBeNull();
		expect(
			parseSave(
				envelope({ ...state, pendingDebt: { playerId: "p9", creditorId: null, amount: 3 } }),
			),
		).toBeNull();
	});

	it("accepts a valid pending prompt and keeps it intact", () => {
		const state = playedGame(8);
		const withDecision = envelope(state, {
			hasRolled: true,
			decision: { kind: "buy", spaceIndex: 1 },
		});
		const parsed = parseSave(withDecision);
		expect(parsed?.hasRolled).toBe(true);
		expect(parsed?.decision).toEqual({ kind: "buy", spaceIndex: 1 });
	});
});

/**
 * v1 → v2 migration (docs/7-milestone-ai-opponents.md §4): legacy saves
 * predate AI Pilots, so every seat resumes as Human/conservative. The
 * migration is envelope surgery only — everything else is lossless, and the
 * migrated match is written back as v2 on load so it never re-migrates.
 */
describe("save migration v1 → v2", () => {
	it("migrates a concrete legacy envelope losslessly (seats default to Human)", () => {
		const parsed = parseSave(LEGACY_V1_SAVE);
		expect(parsed).not.toBeNull();
		expect(parsed?.state.players.map((p) => [p.controller, p.aiProfile])).toEqual([
			["human", "conservative"],
			["human", "conservative"],
		]);
		// Everything else passes through verbatim.
		expect(parsed?.state.players[0].credits).toBe(1320);
		expect(parsed?.state.players[0].pos).toBe(8);
		expect(parsed?.state.players[1].heldCards).toEqual(["transmission-escape-thrusters"]);
		expect(parsed?.state.ownership[8]).toEqual({
			ownerId: "p1",
			outposts: 1,
			starbase: false,
			mortgaged: false,
		});
		expect(parsed?.state.decks.anomaly.draw).toEqual(["anomaly-hyperjump", "anomaly-solar-flare"]);
		expect(parsed?.state.round).toBe(1);
		expect(parsed?.state.turnCount).toBe(3);
		expect(parsed?.hasRolled).toBe(true);
		expect(parsed?.decision).toEqual({ kind: "buy", spaceIndex: 12 });
	});

	it("loadSnapshot writes the migrated match back as v3 (no re-migration on reload)", () => {
		const backing = stubStorage();
		backing.set("xspace-save", LEGACY_V1_SAVE);
		const first = loadSnapshot();
		expect(first).not.toBeNull();
		expect(first?.state.players[0].controller).toBe("human");
		const stored = JSON.parse(backing.get("xspace-save") ?? "{}") as {
			schema: number;
			trade: unknown;
			state: {
				players: { controller: string; aiProfile: string }[];
				auction: unknown;
			};
		};
		// v1 → v2 → v3 chained: seats gain AI fields, the envelope gains the
		// trade slot, and the state gains the auction slot (both null).
		expect(stored.schema).toBe(3);
		expect(stored.trade).toBeNull();
		expect(stored.state.auction).toBeNull();
		expect(stored.state.players[0]).toMatchObject({
			controller: "human",
			aiProfile: "conservative",
		});
		// Second load reads the v3 payload directly — same snapshot, no drift.
		const second = loadSnapshot();
		expect(second).toEqual(first);
	});

	it("rejects v1 envelopes that cannot carry the migration", () => {
		expect(parseSave(JSON.stringify({ schema: 1, state: null }))).toBeNull();
		expect(parseSave(JSON.stringify({ schema: 1, state: { players: "nope" } }))).toBeNull();
		expect(parseSave(JSON.stringify({ schema: 1, state: { players: [42] } }))).toBeNull();
	});

	it("keeps hand-planted seat fields over the legacy defaults", () => {
		const planted = JSON.parse(LEGACY_V1_SAVE) as {
			state: { players: Record<string, unknown>[] };
		};
		planted.state.players[0].controller = "ai";
		planted.state.players[0].aiProfile = "aggressive";
		const parsed = parseSave(JSON.stringify(planted));
		expect(parsed?.state.players[0].controller).toBe("ai");
		expect(parsed?.state.players[0].aiProfile).toBe("aggressive");
		expect(parsed?.state.players[1].controller).toBe("human");
	});

	it("rejects v2 payloads with missing or corrupt seat fields", () => {
		const state = playedGame(9);
		const missing = JSON.parse(envelope(state)) as {
			state: { players: Record<string, unknown>[] };
		};
		delete missing.state.players[0].controller;
		expect(parseSave(JSON.stringify(missing))).toBeNull();
		const corrupt = JSON.parse(envelope(state)) as {
			state: { players: Record<string, unknown>[] };
		};
		corrupt.state.players[0].controller = "robot";
		corrupt.state.players[1].aiProfile = "yolo";
		expect(parseSave(JSON.stringify(corrupt))).toBeNull();
	});
});

/**
 * v2 → v3 migration (docs/8-milestone-trading-auctions.md §4): M5/M6 saves
 * predate Orbital Auctions and Direct Asset Trading. The migration injects
 * `trade: null` on the envelope and `auction: null` on the state, bumps the
 * schema, and is written back as v3 on load. v3 envelopes carrying a live
 * auction or pending offer round-trip losslessly; corrupt shapes reject.
 */
/**
 * Prefs are a single shared JSON record (`xspace-prefs`). The M4 mute writer
 * used to overwrite the whole record, which would clobber a graphics field
 * (and vice versa). These pin the read-modify-write contract in both orders.
 */
describe("prefs record (mute + graphics)", () => {
	it("writing graphics preserves an existing mute preference", () => {
		stubStorage();
		writeMuted(true);
		writeGraphicsMode("enhanced");
		expect(loadMuted()).toBe(true);
		expect(loadGraphicsMode()).toBe("enhanced");
	});

	it("writing mute preserves an existing graphics preference", () => {
		stubStorage();
		writeGraphicsMode("classic");
		writeMuted(true);
		expect(loadGraphicsMode()).toBe("classic");
		expect(loadMuted()).toBe(true);
	});

	it("round-trips both fields in either write order", () => {
		stubStorage();
		writeGraphicsMode("enhanced");
		writeMuted(false);
		expect(loadGraphicsMode()).toBe("enhanced");
		expect(loadMuted()).toBe(false);
	});

	it("treats a legacy mute-only payload as unset graphics", () => {
		const backing = stubStorage();
		backing.set("xspace-prefs", JSON.stringify({ schema: 1, muted: true }));
		expect(loadMuted()).toBe(true);
		expect(loadGraphicsMode()).toBeNull();
	});

	it("rejects a corrupt or wrong-schema prefs record without throwing", () => {
		const backing = stubStorage();
		backing.set("xspace-prefs", "{not json");
		expect(loadMuted()).toBe(false);
		expect(loadGraphicsMode()).toBeNull();
		backing.set("xspace-prefs", JSON.stringify({ schema: 99, muted: true, graphics: "enhanced" }));
		expect(loadMuted()).toBe(false);
		expect(loadGraphicsMode()).toBeNull();
	});

	it("ignores an out-of-range graphics value", () => {
		const backing = stubStorage();
		backing.set("xspace-prefs", JSON.stringify({ schema: 1, muted: false, graphics: "ultra" }));
		expect(loadGraphicsMode()).toBeNull();
	});

	it("reads a legacy prefs record without aiSpeed as normal", () => {
		const backing = stubStorage();
		backing.set("xspace-prefs", JSON.stringify({ schema: 1, muted: true, graphics: "classic" }));
		expect(loadAiSpeed()).toBe("normal");
		expect(loadMuted()).toBe(true);
		expect(loadGraphicsMode()).toBe("classic");
	});

	it("round-trips aiSpeed without clobbering mute or graphics", () => {
		stubStorage();
		writeMuted(true);
		writeGraphicsMode("enhanced");
		writeAiSpeed("fast");
		expect(loadAiSpeed()).toBe("fast");
		writeAiSpeed("normal");
		expect(loadAiSpeed()).toBe("normal");
		expect(loadMuted()).toBe(true);
		expect(loadGraphicsMode()).toBe("enhanced");
	});

	it("degrades a corrupt aiSpeed value to normal", () => {
		const backing = stubStorage();
		backing.set("xspace-prefs", JSON.stringify({ schema: 1, muted: false, aiSpeed: "hyperdrive" }));
		expect(loadAiSpeed()).toBe("normal");
	});
});
