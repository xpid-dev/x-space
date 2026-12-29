import { afterEach, describe, expect, it, vi } from "vitest";
import { createGame, rollDiceAndMove } from "$lib/engine/game";
import type { GameState } from "$lib/engine/types";
import { loadSnapshot, parseSave, SAVE_SCHEMA } from "./persistence";

/**
 * M7 save-schema v3 suites: the v2 → v3 migration chain, live auction +
 * pending trade round-trips, and the strict validators for corrupt
 * auction/trade shapes. Shared fixtures mirror persistence.test.ts (kept
 * local so both files stay under the LOC ratchet).
 */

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

describe("save migration v2 → v3 and v3 round-trips", () => {
	/** A concrete v2 envelope: played state WITHOUT the auction/trade slots. */
	function legacyV2(): string {
		const payload = JSON.parse(envelope(playedGame(11))) as Record<string, unknown>;
		payload.schema = 2;
		const state = payload.state as Record<string, unknown>;
		delete state.auction; // v2 states never carried the slot
		return JSON.stringify(payload);
	}

	it("migrates a v2 envelope losslessly (auction/trade default to null)", () => {
		const parsed = parseSave(legacyV2());
		expect(parsed).not.toBeNull();
		expect(parsed?.state.auction).toBeNull();
		expect(parsed?.trade).toBeNull();
		expect(parsed?.state.turnCount).toBe(playedGame(11).turnCount);
	});

	it("loadSnapshot writes the v2 match back as v3 (no re-migration on reload)", () => {
		const backing = stubStorage();
		backing.set("xspace-save", legacyV2());
		const first = loadSnapshot();
		expect(first).not.toBeNull();
		const stored = JSON.parse(backing.get("xspace-save") ?? "{}") as {
			schema: number;
			trade: unknown;
			state: { auction: unknown };
		};
		expect(stored.schema).toBe(3);
		expect(stored.trade).toBeNull();
		expect(stored.state.auction).toBeNull();
		expect(loadSnapshot()).toEqual(first);
	});

	it("round-trips a live auction and a pending trade offer", () => {
		const state: GameState = {
			...playedGame(12),
			auction: {
				spaceIndex: 5,
				currentBid: 30,
				highBidderId: "p2",
				order: ["p1", "p2"],
				cursor: 0,
				dropped: [],
			},
		};
		const trade = {
			fromId: "p1",
			toId: "p2",
			creditsFrom: 100,
			creditsTo: 0,
			spacesFrom: [5],
			spacesTo: [],
			thrustersFrom: 0,
			thrustersTo: 0,
		};
		const parsed = parseSave(envelope(state, { trade }));
		expect(parsed?.state.auction).toEqual(state.auction);
		expect(parsed?.trade).toEqual(trade);
	});

	it("rejects corrupt v3 auction shapes", () => {
		const base = playedGame(13);
		const good = {
			spaceIndex: 5,
			currentBid: 30,
			highBidderId: "p2",
			order: ["p1", "p2"],
			cursor: 0,
			dropped: [],
		};
		const variants: Record<string, unknown>[] = [
			{ ...good, cursor: 5 }, // out of rotation
			{ ...good, currentBid: 30.5 }, // fractional bid
			{ ...good, highBidderId: "p3" }, // unknown seat
			{ ...good, order: ["p1", "p1"] }, // duplicate seats
			{ ...good, dropped: ["p1"] }, // cursor seat already dropped
			{ ...good, highBidderId: "p1", dropped: ["p1"] }, // high bidder dropped
		];
		for (const auction of variants) {
			expect(
				parseSave(envelope({ ...base, auction } as unknown as GameState)),
				JSON.stringify(auction),
			).toBeNull();
		}
	});

	it("rejects corrupt v3 trade shapes", () => {
		const state = playedGame(14);
		const good = {
			fromId: "p1",
			toId: "p2",
			creditsFrom: 100,
			creditsTo: 0,
			spacesFrom: [],
			spacesTo: [],
			thrustersFrom: 0,
			thrustersTo: 0,
		};
		const variants: Record<string, unknown>[] = [
			{ ...good, creditsFrom: -100 }, // negative credits
			{ ...good, creditsTo: 1.5 }, // fractional credits
			{ ...good, fromId: "p9" }, // unknown seat
			{ ...good, spacesFrom: [99] }, // off-board space
			{ ...good, thrustersTo: 5 }, // too many thrusters
		];
		for (const trade of variants) {
			expect(parseSave(envelope(state, { trade })), JSON.stringify(trade)).toBeNull();
		}
	});
});
