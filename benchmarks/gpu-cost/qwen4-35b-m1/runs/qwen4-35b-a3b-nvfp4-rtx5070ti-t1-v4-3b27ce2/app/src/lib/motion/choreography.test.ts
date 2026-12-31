import { describe, expect, it } from "vitest";
import type { TurnEvents } from "$lib/engine/types";
import { type BeatKind, planTurnChoreography, TURN_BUDGET_MS } from "./choreography";

function events(overrides: Partial<TurnEvents> = {}): TurnEvents {
	return {
		playerIndex: 0,
		dice: [3, 4],
		total: 7,
		doubles: false,
		path: [1, 2, 3, 4, 5, 6, 7],
		earthPayout: false,
		warp: null,
		captured: false,
		escaped: false,
		autoFuelPaid: 0,
		creditsAfter: 1500,
		trappedTurnsAfter: 0,
		...overrides,
	};
}

function plan(overrides: Partial<TurnEvents> = {}, reducedMotion = false) {
	return planTurnChoreography(events(overrides), { reducedMotion });
}

function kinds(beats: readonly { kind: BeatKind }[]): BeatKind[] {
	return beats.map((b) => b.kind);
}

describe("planTurnChoreography — nominal pacing", () => {
	it("orders beats: dice → settle → hops → arrival", () => {
		const { beats } = plan();
		expect(kinds(beats)).toEqual([
			"dice",
			"settle",
			"hop",
			"hop",
			"hop",
			"hop",
			"hop",
			"hop",
			"hop",
			"arrival",
		]);
		expect(beats.filter((b) => b.kind === "hop")).toHaveLength(7);
	});

	it("keeps the dice tumble inside the 650–850ms budget", () => {
		const dice = plan().beats.find((b) => b.kind === "dice");
		expect(dice?.durationMs).toBeGreaterThanOrEqual(650);
		expect(dice?.durationMs).toBeLessThanOrEqual(850);
	});

	it("paces a roll of 7 at a readable 1.2–1.5s flight", () => {
		const flight = plan()
			.beats.filter((b) => b.kind === "hop")
			.reduce((sum, b) => sum + b.durationMs, 0);
		expect(flight).toBeGreaterThanOrEqual(1200);
		expect(flight).toBeLessThanOrEqual(1500);
	});

	it("paces hops at 160–220ms each for short flights", () => {
		const { beats } = plan({ path: [1, 2, 3], total: 3 });
		for (const hop of beats.filter((b) => b.kind === "hop")) {
			expect(hop.durationMs).toBeGreaterThanOrEqual(160);
			expect(hop.durationMs).toBeLessThanOrEqual(220);
		}
	});

	it("inserts the warp set-piece between the last hop and arrival", () => {
		const { beats } = plan({ warp: { from: 7, to: 21 } });
		expect(kinds(beats)).toEqual([
			"dice",
			"settle",
			...Array.from({ length: 7 }, () => "hop"),
			"warp",
			"arrival",
		]);
	});

	it("inserts the capture set-piece and never mixes warp with capture", () => {
		const { beats } = plan({ captured: true, warp: { from: 7, to: 21 } });
		expect(beats.some((b) => b.kind === "capture")).toBe(false); // warp wins, mutually exclusive
		const captured = plan({ captured: true });
		expect(kinds(captured.beats)).toContain("capture");
	});

	it("emits no flight/arrival beats for a trapped non-doubles hold", () => {
		const { beats } = plan({ path: [], total: 5 });
		expect(kinds(beats)).toEqual(["dice", "settle"]);
	});
});

describe("planTurnChoreography — budget guardrails", () => {
	it("collapses every beat to 0ms under prefers-reduced-motion", () => {
		const { beats, totalMs } = plan({ warp: { from: 7, to: 21 } }, true);
		expect(totalMs).toBe(0);
		for (const beat of beats) {
			expect(beat.durationMs).toBe(0);
		}
	});

	it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])(
		"keeps a %i-tile flight within the 3200ms turn ceiling",
		(steps) => {
			const path = Array.from({ length: steps }, (_, i) => i + 1);
			for (const special of [{}, { warp: { from: 7, to: 21 } }, { captured: true }]) {
				const { beats, totalMs } = plan({ ...special, path, total: steps });
				expect(totalMs).toBeLessThanOrEqual(TURN_BUDGET_MS);
				expect(totalMs).toBe(beats.reduce((sum, b) => sum + b.durationMs, 0));
				expect(beats.filter((b) => b.kind === "hop")).toHaveLength(steps);
			}
		},
	);

	it("pins the true worst case: roll 12 landing on a wormhole", () => {
		const path = Array.from({ length: 12 }, (_, i) => i + 1);
		const { beats, totalMs } = plan({ warp: { from: 7, to: 21 }, path, total: 12 });
		expect(totalMs).toBeLessThanOrEqual(TURN_BUDGET_MS);
		// Even squeezed, every hop stays a perceptible step (never a <100ms zip).
		const hops = beats.filter((b) => b.kind === "hop");
		for (const hop of hops) {
			expect(hop.durationMs).toBeGreaterThanOrEqual(100);
		}
		expect(beats.some((b) => b.kind === "warp")).toBe(true);
	});
});
