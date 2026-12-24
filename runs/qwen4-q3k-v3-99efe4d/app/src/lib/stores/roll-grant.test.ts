import { beforeAll, describe, expect, it, vi } from "vitest";

/**
 * REV-1 regression (M4 round 1): roll() must record the Earth Mission Grant as
 * the move's award (0/200/400), never as the credits diff after resolveRoll
 * applied rent internally. A roll that passes Earth onto a Starbase rent
 * (240 > 200) used to log the net (−40): no "Mission Grant" line at all, and
 * the `grant > 0` credits-SFX gate suppressed the chime. It must log "+200"
 * and still chime.
 *
 * Own file on purpose: the `?dice=` seam is read once per store instance, so
 * this suite gets a fresh module registry and a guaranteed deterministic roll.
 */

const { playSpy } = vi.hoisted(() => ({ playSpy: vi.fn() }));

vi.mock("$lib/audio/sfx", () => ({
	sfx: {
		play: playSpy,
		setMuted: () => {},
		get muted(): boolean {
			return false;
		},
	},
}));

import { game } from "./game.svelte";
import type { StorageLike } from "./persistence";

function fakeStorage(): StorageLike {
	const map = new Map<string, string>();
	return {
		getItem: (key) => map.get(key) ?? null,
		setItem: (key, value) => void map.set(key, value),
		removeItem: (key) => void map.delete(key),
	};
}

describe("Earth grant survives same-landing rent (REV-1)", () => {
	beforeAll(() => {
		// node has no window: stub one so the dice seam forces faces 2+3.
		vi.stubGlobal("window", { location: { search: "?dice=2,3" } });
		vi.stubGlobal("localStorage", fakeStorage());
	});

	it("logs +200 and chimes when rent exceeds the grant on an Earth passage", () => {
		game.start(2, { names: ["Nova", "Rigel"] });
		const state = game.state;
		if (state === null) throw new Error("match should be running");
		// P0 one tile short of lapping Earth; P1 holds a Starbase on Venus (2).
		game.state = {
			...state,
			players: state.players.map((p, i) => (i === 0 ? { ...p, position: 25 } : p)),
			ownership: {
				...state.ownership,
				2: { ownerId: 1, upgrades: "starbase", mortgaged: false },
			},
		};
		playSpy.mockClear();
		game.roll(); // 2+3 → crosses Earth (+200), lands on Venus, rent 240.

		// The grant is the move award (200), never the net credits change (−40).
		expect(game.lastMove?.grant).toBe(200);
		expect(game.state?.players[0].credits).toBe(1500 + 200 - 240);

		const grantLines = game.log.filter((line) => line.includes("Mission Grant"));
		expect(grantLines).toEqual(["Mission Grant +200 CR — Earth passage"]);
		expect(game.log.join("\n")).toContain("paid 240 CR");

		// The credits chime keys off the award, so it still fires despite the net loss.
		expect(playSpy).toHaveBeenCalledWith("credits");
		expect(playSpy).toHaveBeenCalledWith("dice");
	});
});
