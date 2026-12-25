import { describe, expect, it } from "vitest";
import { simulateMatch } from "$lib/engine/simulation";
import type { GameState } from "$lib/engine/types";
import {
	ALL_PHASES,
	baseState,
	memoryStorage,
	phaseState,
} from "../../../tests/fixtures/persistenceFixtures";
import {
	clearSave,
	createSavePayload,
	LOG_LIMIT,
	loadSave,
	parseSave,
	SAVE_KEY,
	SAVE_SCHEMA_VERSION,
	type SavePayload,
	type StorageLike,
	serializeSave,
	writeSave,
} from "./persistence";
import { deriveConfig, restoreSession, summarizeSaved } from "./restore";

describe("versioned save persistence", () => {
	it("round-trips every engine phase through serialize/parse", () => {
		for (const phase of ALL_PHASES) {
			const state = phaseState(phase);
			const payload = createSavePayload(state, deriveConfig(state), [
				{ id: 1, text: `phase ${phase}`, tone: "info" },
			]);
			const raw = serializeSave(payload);
			const parsed = parseSave(raw);
			expect(parsed, `phase ${phase}`).not.toBeNull();
			if (!parsed) continue;
			expect(parsed.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
			expect(parsed.state).toEqual(state);
			expect(parsed.state.phase).toBe(phase);
			expect(parsed.lastConfig).toEqual(deriveConfig(state));
			expect(parsed.log).toEqual(payload.log);
		}
	});

	it("round-trips every state visited by seeded engine simulations", () => {
		for (const seed of [1, 7, 23]) {
			for (const count of [2, 4] as const) {
				let checked = 0;
				const phases = new Set<string>();
				const result = simulateMatch(seed, count, (state) => {
					const payload = createSavePayload(state, deriveConfig(state), []);
					const parsed = parseSave(serializeSave(payload));
					expect(
						parsed,
						`seed ${seed} ${count}p round ${state.round} phase ${state.phase}`,
					).not.toBeNull();
					if (parsed) expect(parsed.state).toEqual(state);
					phases.add(state.phase);
					checked += 1;
				});
				expect(result.winnerId).not.toBeNull();
				expect(checked).toBeGreaterThan(10);
				expect(phases.has("awaiting-roll")).toBe(true);
				expect(phases.has("game-over")).toBe(true);
			}
		}
	});

	it("rejects invalid phase invariants and contradictory terminal fields", () => {
		const base = baseState();
		const invalidStates: unknown[] = [
			{ ...base, phase: "liquidation" },
			{ ...base, phase: "card-draw" },
			{ ...base, phase: "buy-decision" },
			{ ...base, phase: "buy-decision", pendingPrompt: { spaceIndex: 1, playerId: 1 } },
			{ ...base, phase: "black-hole-choice", pendingRoll: null },
			{ ...base, phase: "game-over" },
			{ ...base, winnerId: 0 },
			{ ...base, phase: "liquidation", debt: { amount: 10, creditorId: 0, reason: "rent" } },
		];
		for (const state of invalidStates) {
			const raw = JSON.stringify(createSavePayload(state as GameState, null, [], 10));
			expect(parseSave(raw), "invalid state").toBeNull();
		}
	});

	it("filters and truncates logs without removing valid entries", () => {
		const state = baseState();
		const entries = Array.from({ length: 70 }, (_, index) => ({
			id: index + 1,
			text: `entry ${index + 1}`,
			tone: "info" as const,
		}));
		const raw = JSON.stringify({
			...createSavePayload(state, null, entries, 10),
			log: [
				...entries,
				{ id: 1, text: "", tone: "info" },
				{ id: 2, text: "bad tone", tone: "nope" },
				{ id: "x", text: "bad id", tone: "info" },
				null,
			],
		});
		const parsed = parseSave(raw);
		expect(parsed?.log).toHaveLength(LOG_LIMIT);
		expect(parsed?.log[0]?.id).toBe(11);
		expect(parsed?.log.at(-1)?.id).toBe(70);
	});

	it("treats corrupt lastConfig as null but still restores the state", () => {
		const state = baseState();
		const raw = JSON.stringify({
			...createSavePayload(state, null, [], 10),
			lastConfig: { count: 2, players: [], modifiers: { quickStart: "yes" } },
		});
		const parsed = parseSave(raw);
		expect(parsed).not.toBeNull();
		expect(parsed?.state).toEqual(state);
		expect(parsed?.lastConfig).toBeNull();
	});

	it("loads valid saves and clears corrupt or incompatible saves", () => {
		const storage = memoryStorage();
		const payload = createSavePayload(phaseState("awaiting-roll"), null, [], 123);
		expect(writeSave(payload, storage)).toBe(true);
		expect(loadSave(storage)).toEqual(payload);

		storage.setItem(SAVE_KEY, "{definitely not json");
		expect(loadSave(storage)).toBeNull();
		expect(storage.getItem(SAVE_KEY)).toBeNull();

		storage.setItem(
			SAVE_KEY,
			JSON.stringify({ ...payload, schemaVersion: SAVE_SCHEMA_VERSION + 1 }),
		);
		expect(loadSave(storage)).toBeNull();
		expect(storage.getItem(SAVE_KEY)).toBeNull();
	});

	it("stays silent when storage throws or is unavailable", () => {
		expect(loadSave(null)).toBeNull();
		expect(writeSave(createSavePayload(baseState(), null, [], 1), null)).toBe(false);
		expect(() => clearSave(null)).not.toThrow();

		const failing: StorageLike = {
			getItem: () => {
				throw new Error("blocked");
			},
			setItem: () => {
				throw new Error("quota");
			},
			removeItem: () => {
				throw new Error("blocked");
			},
		};
		expect(loadSave(failing)).toBeNull();
		expect(writeSave(createSavePayload(baseState(), null, [], 1), failing)).toBe(false);
		expect(() => clearSave(failing)).not.toThrow();
	});
});

describe("restored session helpers", () => {
	it("renumbers log ids to prevent duplicate keys after reload", () => {
		const state = phaseState("awaiting-end-turn");
		const payload: SavePayload = createSavePayload(
			state,
			null,
			[
				{ id: 41, text: "first", tone: "info" },
				{ id: 99, text: "second", tone: "move" },
			],
			500,
		);
		const restored = restoreSession(payload);
		expect(restored.log.map((entry) => entry.id)).toEqual([1, 2]);
		expect(restored.log.map((entry) => entry.text)).toEqual(["first", "second"]);
		expect(restored.lastConfig).toEqual(deriveConfig(state));
	});

	it("summarizes pending saves for the resume prompt", () => {
		const state = phaseState("buy-decision");
		const saved = createSavePayload(state, null, [], 777);
		expect(summarizeSaved(saved)).toEqual({
			round: state.round,
			playerCount: 2,
			activeName: state.players[0]?.name ?? "",
			savedAt: 777,
		});
		expect(summarizeSaved(null)).toBeNull();
	});
});
