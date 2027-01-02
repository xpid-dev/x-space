import { describe, expect, it, vi } from "vitest";
import type { GameState, LastMove, Player } from "$lib/engine/types";
import { DICE_TUMBLE_MS, EARTH_MS, stepDuration, WARP_MS } from "./choreography";
import { type FlightHost, playFlight } from "./flight";

function fakeHost() {
	const timers: { delay: number; fn: () => void }[] = [];
	const host: FlightHost = {
		displayPositions: { p0: 0 },
		flyingPlayerId: null,
		arrivingPlayerId: null,
		warpEffect: null,
		captureEffect: null,
		earthEffect: null,
		schedule(delay, fn) {
			timers.push({ delay, fn });
		},
		settle: vi.fn(),
		pushLog: vi.fn(),
	};
	return { host, timers };
}
const player = { id: "p0", index: 0 } as Player;
const state = {} as GameState;
function run(timers: { fn: () => void }[]) {
	for (const t of timers) t.fn();
}

describe("playFlight Earth Flyby", () => {
	it("sets earthEffect when a dice step lands on 0 and settles after EARTH_MS", () => {
		const { host, timers } = fakeHost();
		const move: LastMove = {
			playerId: "p0",
			from: 26,
			steps: [27, 0, 1],
			finalPosition: 1,
			passedEarth: true,
			trapped: false,
		};
		playFlight(host, state, [1, 2], move, player);
		run(timers);
		expect(host.earthEffect).toBe("p0");
		expect(timers.at(-1)?.delay).toBe(DICE_TUMBLE_MS + 2 * stepDuration(3) + EARTH_MS);
		expect(host.settle).toHaveBeenCalledWith(state);
	});
	it("warp 21->7 fires earthEffect at warp start and holds WARP_MS", () => {
		const { host, timers } = fakeHost();
		const move: LastMove = {
			playerId: "p0",
			from: 12,
			steps: [13, 14, 15, 16, 17, 18, 19, 20, 21],
			finalPosition: 7,
			passedEarth: true,
			trapped: false,
			warpedFrom: 21,
		};
		playFlight(host, state, [4, 5], move, player);
		run(timers);
		expect(host.earthEffect).toBe("p0");
		expect(host.warpEffect).toEqual({ from: 21, to: 7, playerId: "p0" });
		expect(timers.at(-1)?.delay).toBe(DICE_TUMBLE_MS + 8 * stepDuration(9) + WARP_MS);
	});
	it("plain move sets arriving only on the final hop", () => {
		const { host, timers } = fakeHost();
		const move: LastMove = {
			playerId: "p0",
			from: 0,
			steps: [1, 2, 3],
			finalPosition: 3,
			passedEarth: false,
			trapped: false,
		};
		playFlight(host, state, [1, 2], move, player);
		// Run only step timers (first 3).
		for (const t of timers.slice(0, 3)) t.fn();
		expect(host.arrivingPlayerId).toBe("p0");
		expect(host.earthEffect).toBeNull();
	});
});
