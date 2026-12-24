import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aiActorId } from "$lib/engine/ai";
import { ai } from "./ai.svelte";
import { game, normalizeShips } from "./game.svelte";
import { auctionDrop } from "./negotiation.svelte";
import { loadSave, type SaveEnvelope, type StorageLike, writeSave } from "./persistence";

/**
 * Regression tests for REV-1 (M3 round 1): rematch() dropped the StartOptions
 * of the match it was replaying, silently resetting custom names, ship
 * colors/icons, and Fast-Pace Modifiers to defaults. The store now caches the
 * last StartOptions and replays them on Rematch.
 */

const ROSTER = {
	names: ["Nova", "Rigel", "Vega"],
	ships: [
		{ color: "#ff5d8f", icon: "satellite" },
		{ color: "#7c5cff", icon: "orbit" },
		{ color: "#2dd4bf", icon: "rocket" },
	],
	modifiers: { quickStart: true, turnLimit: true, hostileTakeover: true },
} as const;

describe("rematch replays the match roster (REV-1)", () => {
	beforeEach(() => {
		game.quit();
	});

	it("restarts with the same names, ships, and modifiers as the last start", () => {
		game.start(3, { ...ROSTER });
		game.rematch();

		const state = game.state;
		expect(state).not.toBeNull();
		expect(state?.players.map((p) => p.name)).toEqual(["Nova", "Rigel", "Vega"]);
		expect(state?.players.map((p) => p.ship)).toEqual([...ROSTER.ships]);
		expect(state?.modifiers).toEqual({
			quickStart: true,
			turnLimit: true,
			hostileTakeover: true,
		});
	});

	it("replays the cached options on consecutive rematches", () => {
		game.start(2, { ...ROSTER, names: ["Nova", "Rigel"] });
		game.rematch();
		game.rematch();

		expect(game.state?.players.map((p) => p.name)).toEqual(["Nova", "Rigel"]);
		expect(game.state?.modifiers.quickStart).toBe(true);
	});

	it("a fresh start() replaces the cached roster for the next rematch", () => {
		game.start(2, { ...ROSTER, names: ["Nova", "Rigel"] });
		game.start(2, { names: ["Altair", "Lyra"], modifiers: { turnLimit: true } });
		game.rematch();

		expect(game.state?.players.map((p) => p.name)).toEqual(["Altair", "Lyra"]);
		expect(game.state?.modifiers).toEqual({
			quickStart: false,
			turnLimit: true,
			hostileTakeover: false,
		});
		// Default ships are restored only when the player chose defaults.
		expect(game.state?.players[0].ship.color).not.toBe("#ff5d8f");
	});
});

/**
 * Regression tests for QA-1 (M5 round 1): Setup accepted the same hull color
 * for two or more players, so their board tokens rendered pixel-identical
 * (same color, same rocket icon) at Earth and on shared tiles. The store now
 * normalizes any duplicate hull deterministically before createGame, and the
 * cached rematch roster carries the normalized hulls.
 */
describe("hull colors are unique per crew (QA-1)", () => {
	beforeEach(() => {
		game.quit();
	});

	it("normalizeShips is a no-op for undefined and unique rosters", () => {
		expect(normalizeShips(undefined, 2)).toBeUndefined();
		const unique = [
			{ color: "#38bdf8", icon: "satellite" },
			{ color: "#f472b6", icon: "orbit" },
		];
		expect(normalizeShips(unique, 2)).toEqual(unique);
	});

	it("normalizeShips reassigns duplicates to the first unused default hull", () => {
		// Defaults: #38bdf8, #f472b6, #a3e635, #fbbf24.
		const ships = [
			{ color: "#f472b6", icon: "rocket" },
			{ color: "#f472b6", icon: "rocket" }, // duplicate → first unused default
			{ color: "#a3e635", icon: "rocket" },
		];
		const result = normalizeShips(ships, 3);
		expect(result?.map((s) => s.color)).toEqual(["#f472b6", "#38bdf8", "#a3e635"]);
		// Icons and untouched hulls pass through by reference.
		expect(result?.[0]).toBe(ships[0]);
		expect(result?.[2]).toBe(ships[2]);
		expect(result?.[1].icon).toBe("rocket");
	});

	it("normalizeShips resolves a fully duplicated 4-ship roster deterministically", () => {
		const ships = Array.from({ length: 4 }, () => ({ color: "#f472b6", icon: "rocket" }));
		const result = normalizeShips(ships, 4);
		const colors = result?.map((s) => s.color);
		expect(new Set(colors).size).toBe(4);
		expect(colors).toEqual(["#f472b6", "#38bdf8", "#a3e635", "#fbbf24"]);
		// Same input twice → same roster (determinism for rematch replays).
		expect(normalizeShips(ships, 4)).toEqual(result);
	});

	it("start() renders duplicate rosters with unique token hulls", () => {
		game.start(3, {
			ships: [
				{ color: "#f472b6", icon: "rocket" },
				{ color: "#f472b6", icon: "rocket" },
				{ color: "#a3e635", icon: "rocket" },
			],
		});
		const players = game.state?.players ?? [];
		const colors = players.map((p) => p.ship.color);
		expect(new Set(colors).size).toBe(3);
		expect(colors[0]).toBe("#f472b6"); // first claim kept
		expect(players.map((p) => p.ship.icon)).toEqual(["rocket", "rocket", "rocket"]);
	});

	it("rematch replays the normalized unique roster, names included", () => {
		game.start(2, {
			names: ["Nova", "Rigel"],
			ships: [
				{ color: "#f472b6", icon: "rocket" },
				{ color: "#f472b6", icon: "rocket" },
			],
		});
		game.rematch();
		game.rematch();
		const colors = game.state?.players.map((p) => p.ship.color) ?? [];
		expect(new Set(colors).size).toBe(2);
		expect(game.state?.players.map((p) => p.name)).toEqual(["Nova", "Rigel"]);
	});
});

/** In-memory StorageLike fake — the seam for the resume-flow tests. */
function fakeStorage(): StorageLike {
	const map = new Map<string, string>();
	return {
		getItem: (key) => map.get(key) ?? null,
		setItem: (key, value) => void map.set(key, value),
		removeItem: (key) => void map.delete(key),
	};
}

describe("auto-save & resume (Milestone 4)", () => {
	beforeEach(() => {
		game.quit();
		vi.stubGlobal("localStorage", fakeStorage());
	});
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	function storage(): StorageLike {
		return (globalThis as { localStorage: StorageLike }).localStorage;
	}

	it("start() auto-saves and quit() clears the save", () => {
		game.start(2, { names: ["Nova", "Rigel"] });
		expect(loadSave(storage())).not.toBeNull();
		game.quit();
		expect(loadSave(storage())).toBeNull();
	});

	it("every transition re-persists (roll, buy, end turn)", () => {
		game.start(2);
		const before = loadSave(storage());
		game.roll();
		const afterRoll = loadSave(storage());
		expect(afterRoll).not.toBeNull();
		expect(afterRoll?.savedAt).toBeGreaterThanOrEqual(before?.savedAt ?? 0);
		if (game.prompt?.kind === "buy") game.buy();
		if (game.canEnd) game.advance();
		expect(loadSave(storage())).not.toBeNull();
		expect(game.state?.phase).toBe("playing");
	});

	it("resume restores the exact state, prompt, log, and rematch roster", () => {
		game.start(3, { ...ROSTER });
		game.roll(); // dice settle from Math.random in node; prompt may vary
		const saved = loadSave(storage());
		expect(saved).not.toBeNull();

		// Simulate a browser reload: quit wipes live state and storage, then the
		// envelope is "found" again and re-loaded.
		game.quit();
		expect(game.state).toBeNull();
		writeSave(storage(), saved as SaveEnvelope);
		game.loadSaved();
		expect(game.savedMatch).not.toBeNull();

		game.resume();
		expect(game.state).toEqual(saved?.state);
		expect(game.prompt).toEqual(saved?.prompt);
		expect(game.log).toEqual(saved?.log);
		expect(game.handoff).not.toBeNull(); // resumed player gets the banner cue
		expect(game.savedMatch).toBeNull();

		// REV-1 contract survives resume: rematch replays the saved roster.
		game.rematch();
		expect(game.state?.players.map((p) => p.name)).toEqual([...ROSTER.names]);
		expect(game.state?.modifiers).toEqual({
			quickStart: true,
			turnLimit: true,
			hostileTakeover: true,
		});
	});

	it("victory clears the save so a finished match never offers Resume", () => {
		game.start(2);
		// Force an unpayable bank debt, then declare bankruptcy → elimination.
		const current = game.state;
		if (current === null) throw new Error("match should be running");
		game.state = { ...current, debt: { amount: 999999, creditorId: null }, dice: [3, 4] };
		game.bankrupt();
		expect(game.state?.phase).toBe("victory");
		expect(loadSave(storage())).toBeNull();
		expect(game.savedMatch).toBeNull();
	});

	it("a corrupt save on load offers no resume and never crashes", () => {
		storage().setItem("x-space/save/v1", "{tampered");
		game.loadSaved();
		expect(game.savedMatch).toBeNull();
		expect(loadSave(storage())).toBeNull(); // key dropped
		// The app still works: a fresh match starts and saves normally.
		game.start(2);
		expect(loadSave(storage())).not.toBeNull();
	});
});

/**
 * Milestone 6 — per-seat Human/AI configuration, the match-generation token
 * (AI controller cancel seam), and the RFC-review blocking pin: engine verbs
 * stay callable while the AI is in flight (control locking is view-only).
 */
describe("seat roster & match generation (Milestone 6)", () => {
	beforeEach(() => {
		game.quit();
		vi.stubGlobal("localStorage", fakeStorage());
	});
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	function storage(): StorageLike {
		return (globalThis as { localStorage: StorageLike }).localStorage;
	}

	it("defaults every seat to Human with no AI chrome", () => {
		game.start(2);
		expect(game.controllers).toEqual(["human", "human"]);
		expect(game.aiProfiles).toEqual(["conservative", "conservative"]);
		expect(game.activeIsAi).toBe(false);
		expect(game.hasAi).toBe(false);
	});

	it("start() normalizes the seat roster and caches it for rematch (REV-1)", () => {
		game.start(3, {
			names: ["Nova", "Rigel", "Vega"],
			controllers: ["ai", "nonsense" as unknown as "ai", "human"],
			aiProfiles: ["aggressive"],
		});
		expect(game.controllers).toEqual(["ai", "human", "human"]);
		expect(game.aiProfiles).toEqual(["aggressive", "conservative", "conservative"]);
		expect(game.activeIsAi).toBe(true);
		expect(game.hasAi).toBe(true);
		expect(game.controllerOf(0)).toBe("ai");
		expect(game.profileOf(0)).toBe("aggressive");
		expect(game.profileOf(2)).toBe("conservative");

		game.rematch();
		expect(game.controllers).toEqual(["ai", "human", "human"]);
		expect(game.aiProfiles).toEqual(["aggressive", "conservative", "conservative"]);
	});

	it("resume restores the seat roster from the v2 save", () => {
		game.start(2, { controllers: ["ai", "human"], aiProfiles: ["aggressive", "conservative"] });
		const saved = loadSave(storage());
		expect(saved).not.toBeNull();
		game.quit();
		writeSave(storage(), saved as SaveEnvelope);
		game.loadSaved();
		game.resume();
		expect(game.controllers).toEqual(["ai", "human"]);
		expect(game.aiProfiles).toEqual(["aggressive", "conservative"]);
		// Rematch of a resumed AI match keeps the AI seats.
		game.rematch();
		expect(game.controllers).toEqual(["ai", "human"]);
	});

	it("generation bumps on every match lifecycle change", () => {
		const before = game.generation;
		game.start(2);
		expect(game.generation).toBeGreaterThan(before);
		const afterStart = game.generation;
		game.quit();
		expect(game.generation).toBeGreaterThan(afterStart);
		const afterQuit = game.generation;
		game.loadSaved();
		expect(game.generation).toBeGreaterThan(afterQuit);
	});

	it("victory bumps the generation so in-flight AI work cancels", () => {
		game.start(2);
		const before = game.generation;
		const current = game.state;
		if (current === null) throw new Error("match should be running");
		game.state = { ...current, debt: { amount: 999999, creditorId: null }, dice: [3, 4] };
		game.bankrupt();
		expect(game.state?.phase).toBe("victory");
		expect(game.generation).toBeGreaterThan(before);
	});

	it("engine verbs stay callable while the AI is in flight (view-only locking)", () => {
		// RFC review blocking #1: canRoll/canEnd must NOT gate on aiBusy — the
		// controller dispatches through the same verbs a human click would.
		game.start(2);
		ai.aiBusy = true; // the controller flag is up; store methods never read it
		try {
			game.roll();
			expect(game.state?.dice).not.toBeNull();
			// Resolve any landing prompt, then end the turn — all while aiBusy.
			// Milestone 7: a pass on an unclaimed world may open an Orbital
			// Auction — drop both bidders so the turn settles deterministically.
			let guard = 0;
			while ((game.prompt !== null || game.state?.auction !== null) && guard++ < 8) {
				if (game.prompt?.kind === "buy") game.pass();
				else if (game.prompt?.kind === "upgrade") game.skipUpgrade();
				else if (game.prompt?.kind === "card") game.continueCard();
				else if (game.prompt?.kind === "takeover") game.declineTakeover();
				else if (game.state !== null && game.state.auction !== null)
					auctionDrop(game, aiActorId(game.state));
			}
			expect(game.state?.debt).toBeNull();
			expect(game.canEnd).toBe(true);
			game.advance();
			expect(game.state?.dice).toBeNull();
			expect(game.state?.currentPlayerIndex).toBe(1);
		} finally {
			ai.aiBusy = false;
		}
	});
});
