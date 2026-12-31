import { describe, expect, it } from "vitest";
import {
	ARRIVAL_MS,
	CAPTURE_MS,
	DICE_SETTLE_MS,
	DICE_TUMBLE_MS,
	HOP_MS,
	planFlight,
	WARP_EXIT_MS,
	WARP_MS,
	warpFlybyDelay,
} from "./choreography";

const identity = {
	playerId: "player-1",
	nonce: 1,
	startPosition: 0,
} as const;

describe("flight choreography plan", () => {
	it("keeps every ordinary hop and the arrival beat", () => {
		const flight = planFlight({
			...identity,
			finalPosition: 3,
			path: [1, 2, 3],
			special: null,
		});
		expect(flight.path).toEqual([1, 2, 3]);
		expect(flight.specialStart).toBe(-1);
		expect(flight.duration).toBe(3 * HOP_MS + ARRIVAL_MS);
	});

	it("overlaps only the final two approach hops with a worst-case warp", () => {
		const flight = planFlight({
			...identity,
			startPosition: 23,
			finalPosition: 21,
			path: [24, 25, 26, 27, 0, 1, 2, 3, 4, 5, 6, 7],
			special: { type: "warp", from: 7, to: 21 },
		});
		expect(flight.specialStart).toBe(10);
		expect(flight.special?.approachMs).toBe(2 * HOP_MS);
		expect(flight.special?.duration).toBe(WARP_MS);
		expect(flight.duration).toBe(10 * HOP_MS + WARP_MS);
		const warp = flight.special;
		if (warp?.type !== "warp") throw new Error("Expected a warp flight");
		expect(warp.travelMs).toBe(WARP_MS - warp.approachMs - WARP_EXIT_MS);
		expect(warp.exitDelay).toBe(warp.approachMs + warp.travelMs);
		expect(warp.exitDelay + WARP_EXIT_MS).toBe(warp.duration);
		expect(DICE_TUMBLE_MS + DICE_SETTLE_MS + flight.duration).toBeLessThanOrEqual(3200);
	});

	it("keeps a worst-case capture within the same ceiling", () => {
		const flight = planFlight({
			...identity,
			startPosition: 2,
			finalPosition: 14,
			path: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14],
			special: { type: "capture", position: 14 },
		});
		expect(flight.special?.duration).toBe(CAPTURE_MS);
		expect(DICE_TUMBLE_MS + DICE_SETTLE_MS + flight.duration).toBeLessThanOrEqual(3200);
	});

	it("schedules a Beta warp flyby during the warp rather than at entry", () => {
		const flight = planFlight({
			...identity,
			startPosition: 15,
			finalPosition: 7,
			path: [16, 17, 18, 19, 20, 21],
			special: { type: "warp", from: 21, to: 7 },
		});
		const warpPath = [22, 23, 24, 25, 26, 27, 0, 1, 2, 3, 4, 5, 6, 7];
		const delay = warpFlybyDelay(warpPath, flight.special);
		const warp = flight.special;
		if (warp?.type !== "warp") throw new Error("Expected a warp flight");
		expect(delay).toBeGreaterThan(0);
		expect(delay).toBeLessThan(warp.travelMs);
		expect(warpFlybyDelay([8, 9, 10], flight.special)).toBeNull();
	});
});
