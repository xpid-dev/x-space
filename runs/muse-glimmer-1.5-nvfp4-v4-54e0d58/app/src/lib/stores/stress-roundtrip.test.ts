import { describe, expect, it } from "vitest";
import { playAiMatch, playMatch } from "$lib/engine/simulation";
import { loadSavedGame, saveGame, validateSavedState } from "./persistence";

function fakeStorage() {
	const map = new Map<string, string>();
	return {
		getItem: (key: string) => map.get(key) ?? null,
		setItem: (key: string, value: string) => void map.set(key, value),
		removeItem: (key: string) => void map.delete(key),
		map,
	};
}

describe("stress finals survive a save/load round-trip", () => {
	const cases: { label: string; run: () => ReturnType<typeof playMatch> }[] = [
		{ label: "2p standard", run: () => playMatch(301, 2) },
		{ label: "3p standard", run: () => playMatch(302, 3) },
		{ label: "4p standard", run: () => playMatch(303, 4) },
		{
			label: "2p quickStart mixed",
			run: () => playAiMatch(304, 2, [null, "aggressive"], { quickStart: true }),
		},
		{
			label: "3p hostileTakeover all-AI",
			run: () =>
				playAiMatch(305, 3, ["conservative", "aggressive", "conservative"], {
					hostileTakeover: true,
				}),
		},
		{
			label: "4p turnLimit mixed",
			run: () =>
				playAiMatch(306, 4, [null, "aggressive", "conservative", "aggressive"], {
					turnLimit: true,
				}),
		},
		{
			label: "4p all modifiers all-AI",
			run: () =>
				playAiMatch(307, 4, ["conservative", "aggressive", "conservative", "aggressive"], {
					quickStart: true,
					turnLimit: true,
					hostileTakeover: true,
				}),
		},
	];

	for (const { label, run } of cases) {
		it(`${label} validates and round-trips through v3 storage`, () => {
			const { finalState } = run();
			expect(validateSavedState(finalState)).not.toBeNull();
			const storage = fakeStorage();
			expect(saveGame(finalState, storage)).toBe(true);
			const loaded = loadSavedGame(storage);
			expect(loaded.status).toBe("ok");
			if (loaded.status !== "ok") throw new Error("expected ok");
			expect(loaded.state.winnerId).toBe(finalState.winnerId);
			expect(loaded.state.players.map((p) => p.credits)).toEqual(
				finalState.players.map((p) => p.credits),
			);
			expect(loaded.state.modifiers).toEqual(finalState.modifiers);
		});
	}

	it("corrupt, truncated, and future-version saves recover without throwing", () => {
		const storage = fakeStorage();
		storage.setItem("xspace.save.v3", "{truncated");
		expect(() => loadSavedGame(storage)).not.toThrow();
		expect(loadSavedGame(storage)).toEqual({ status: "none" });

		storage.setItem("xspace.save.v3", JSON.stringify({ version: 99, state: {} }));
		expect(loadSavedGame(storage)).toEqual({ status: "corrupt" });

		const hostile = {
			getItem: () => {
				throw new Error("denied");
			},
			setItem: () => {
				throw new Error("denied");
			},
			removeItem: () => {
				throw new Error("denied");
			},
		};
		expect(() => loadSavedGame(hostile)).not.toThrow();
		expect(loadSavedGame(hostile)).toEqual({ status: "none" });
		expect(() => saveGame(playMatch(1, 2).finalState, hostile)).not.toThrow();
	});
});
