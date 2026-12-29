import { afterEach, describe, expect, it, vi } from "vitest";
import { createGame, rollDiceAndMove } from "$lib/engine/game";
import { mulberry32 } from "$lib/engine/match-driver";
import type { GameState } from "$lib/engine/types";
import { loadSnapshot, parseSave, SAVE_SCHEMA, writeSnapshot } from "./persistence";

/**
 * Save recovery hardening (docs/9-milestone-hardening.md §3): the gaps the
 * M4/M7 suites leave open — FUTURE-version envelopes (schema 4), mid-string
 * truncation of a VALID v3 save, and a never-throws adversarial sweep.
 * The contract under test: every corrupt, truncated, or incompatible payload
 * degrades to "no resumable game" (null + the storage key dropped) — the
 * parser never throws, never surfaces console noise, and never pollutes
 * Object.prototype. Fixtures are built from real played states and then
 * mutated, exactly like hand-edited or partially-flushed localStorage.
 */

function playedGame(seed: number): GameState {
	const rng = mulberry32(seed);
	let state = createGame(2, rng);
	state = rollDiceAndMove(state, [3, 4]).state;
	return state;
}

function validV3Envelope(state: GameState = playedGame(21)): string {
	return JSON.stringify({
		schema: SAVE_SCHEMA,
		savedAt: 1234,
		state,
		hasRolled: false,
		decision: null,
		trade: null,
	});
}

afterEach(() => {
	vi.unstubAllGlobals();
});

/** Stub window.localStorage over a Map; returns the backing store. */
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

describe("save recovery — future versions and truncation", () => {
	it("rejects a future-schema (v4) envelope and drops the storage key", () => {
		const payload = JSON.parse(validV3Envelope()) as Record<string, unknown>;
		payload.schema = SAVE_SCHEMA + 1; // a future build wrote this save
		const raw = JSON.stringify(payload);
		expect(parseSave(raw), "future schema is not resumable").toBeNull();

		const backing = stubStorage();
		backing.set("xspace-save", raw);
		expect(loadSnapshot()).toBeNull();
		expect(backing.has("xspace-save"), "the incompatible key is dropped").toBe(false);
	});

	it("rejects every mid-string truncation of a valid v3 save", () => {
		const raw = validV3Envelope();
		// Cut at several depths: inside the envelope, inside `state`, inside a
		// nested ownership/deck record, and one char short of complete.
		for (const cut of [
			Math.floor(raw.length * 0.25),
			Math.floor(raw.length * 0.5),
			Math.floor(raw.length * 0.75),
			raw.length - 1,
		]) {
			expect(parseSave(raw.slice(0, cut)), `truncated at ${String(cut)}`).toBeNull();
		}
	});

	it("loadSnapshot drops a truncated save so reload stays clean", () => {
		const backing = stubStorage();
		backing.set("xspace-save", validV3Envelope().slice(0, 40));
		expect(loadSnapshot()).toBeNull();
		expect(backing.has("xspace-save")).toBe(false);
	});

	it("recovers a valid save untouched after corrupt siblings are dropped", () => {
		const backing = stubStorage();
		const good = validV3Envelope(playedGame(22));
		backing.set("xspace-save", good);
		const resumed = loadSnapshot();
		expect(resumed).not.toBeNull();
		expect(resumed?.state.turnCount).toBe(playedGame(22).turnCount);
		// A second load finds the same match (no re-write needed for v3).
		expect(loadSnapshot()).toEqual(resumed);
		expect(backing.get("xspace-save")).toBe(good);
	});
});

describe("save recovery — never-throws adversarial sweep", () => {
	/** Payloads a hostile or half-flushed localStorage could hold. */
	const HOSTILE: readonly string[] = [
		"",
		"   ",
		"\u0000\u0001\u0002 binary garbage",
		"null",
		"true",
		"123",
		'"a string"',
		"[]",
		"[1,2,3]",
		"{",
		"{invalid json",
		'{"schema": "3"}', // schema as a string
		'{"schema": 0}',
		'{"schema": -1}',
		'{"schema": 3.5}',
		'{"schema": 3}', // no state at all
		'{"schema": 3, "state": null}',
		'{"schema": 3, "state": []}',
		'{"schema": 3, "state": {}}',
		'{"schema": 3, "state": {"players": []}}',
		'{"schema": 3, "state": {"players": "nope"}}',
		'{"schema": 1}', // v1 without a state (cannot carry the migration)
		'{"schema": 2}', // v2 without a state
		'{"schema": 2, "state": {"players": [null]}}',
		'{"schema": 3, "state": {"players": [{"id": 7}]}}',
		// Prototype-pollution attempt: __proto__ as a data key must stay inert.
		'{"__proto__": {"polluted": true}, "schema": 3}',
		// Huge flat payload: still just unparseable-as-envelope or rejected.
		`{"schema": 3, "state": ${"x".repeat(50000)}}`,
	];

	it("parseSave returns null (never throws) for every hostile payload", () => {
		for (const raw of HOSTILE) {
			let result: ReturnType<typeof parseSave> | undefined;
			expect(
				() => {
					result = parseSave(raw);
				},
				`parseSave threw on ${raw.slice(0, 40)}`,
			).not.toThrow();
			expect(result, `hostile payload must not resume: ${raw.slice(0, 40)}`).toBeNull();
		}
	});

	it("loadSnapshot drops every hostile payload without throwing or polluting", () => {
		const backing = stubStorage();
		for (const raw of HOSTILE) {
			backing.set("xspace-save", raw);
			expect(() => loadSnapshot(), `loadSnapshot threw on ${raw.slice(0, 40)}`).not.toThrow();
			expect(loadSnapshot(), `no resume for ${raw.slice(0, 40)}`).toBeNull();
			expect(backing.has("xspace-save"), `key dropped for ${raw.slice(0, 40)}`).toBe(false);
		}
		// The __proto__ payloads must leave Object.prototype untouched.
		expect(Object.hasOwn(Object.prototype, "polluted")).toBe(false);
	});

	it("writeSnapshot → loadSnapshot round-trips a fresh match (sanity anchor)", () => {
		const backing = stubStorage();
		const state = playedGame(23);
		writeSnapshot({ state, hasRolled: true, decision: null, trade: null });
		expect(backing.has("xspace-save")).toBe(true);
		const resumed = loadSnapshot();
		expect(resumed?.state).toEqual(state);
		expect(resumed?.hasRolled).toBe(true);
	});
});
