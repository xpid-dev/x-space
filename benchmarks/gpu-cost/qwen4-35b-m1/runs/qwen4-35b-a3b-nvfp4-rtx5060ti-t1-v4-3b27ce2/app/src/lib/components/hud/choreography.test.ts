// @vitest-environment happy-dom
/**
 * View-layer choreography regression coverage (remediation REV-2):
 * - the mandated dice settle hold must be scheduled before the flight beat,
 * - the tumble must orient each cube to its rolled face.
 *
 * Element.animate is patched to ~1ms durations so the real Web Animations
 * machinery still runs (typed Animation objects, finished promises) while the
 * timeline stays fast. Timing assertions never poll wall clocks: they inspect
 * the delays the choreographer schedules, per eslint's unit-test rules.
 */

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { TurnResult } from "$lib/engine/types";
import { computeLayout } from "../board/geometry";
import { Choreographer, type ChoreographyHooks, DICE_HOLD_MS } from "./choreography";

const FAST_ANIM_MS = 1;
/** choreography.ts PULSE_MS — flight-beat tile pulses. */
const PULSE_MS = 420;

const originalAnimate = Element.prototype.animate;

beforeAll(() => {
	Element.prototype.animate = function (
		keyframes: Keyframe[] | PropertyIndexedKeyframes | null,
		options?: number | KeyframeAnimationOptions,
	): Animation {
		const fast =
			typeof options === "number"
				? { duration: FAST_ANIM_MS }
				: { ...options, duration: FAST_ANIM_MS };
		return originalAnimate.call(this, keyframes, fast);
	};
});

afterAll(() => {
	Element.prototype.animate = originalAnimate;
});

afterEach(() => {
	vi.restoreAllMocks();
});

function movementTurn(
	dice: readonly [number, number],
	steps: readonly number[],
	landedOn: number,
): TurnResult {
	return {
		dice,
		total: dice[0] + dice[1],
		doubles: dice[0] === dice[1],
		steps,
		landedOn,
		earthGrant: false,
		creditsDelta: 0,
	};
}

interface Rig {
	choreo: Choreographer;
	dice: HTMLElement[];
}

function rig(): Rig {
	const choreo = new Choreographer();
	const layout = computeLayout(1440, 900);
	const tiles = layout.tiles.map(() => document.createElement("div"));
	const token = document.createElement("div");
	const dice = [document.createElement("div"), document.createElement("div")];
	choreo.registerTiles(tiles);
	choreo.registerTokens([token]);
	choreo.registerDice(dice);
	choreo.registerLayout(() => layout);
	return { choreo, dice };
}

const idleHooks: ChoreographyHooks = { setVisualTile: () => {} };

describe("Choreographer turn timeline", () => {
	it("schedules the dice settle hold before the flight beat begins", async () => {
		const { choreo } = rig();
		const timerSpy = vi.spyOn(window, "setTimeout");
		const visited: Array<[number, number]> = [];
		const hooks: ChoreographyHooks = {
			setVisualTile: (playerId, tile) => {
				visited.push([playerId, tile]);
			},
		};

		await choreo.playTurn(0, movementTurn([2, 2], [3, 4], 4), hooks);
		choreo.cancel();

		// Regression (REV-2): the settle hold was skipped entirely and the ship
		// took off mid-tumble. The hold timer must be scheduled — and must come
		// before the flight beat's tile pulses.
		const delays = timerSpy.mock.calls
			.map((call) => call[1])
			.filter((ms): ms is number => typeof ms === "number");
		expect(delays).toContain(DICE_HOLD_MS);
		const holdAt = delays.indexOf(DICE_HOLD_MS);
		const firstPulseAt = delays.indexOf(PULSE_MS);
		expect(holdAt).toBeGreaterThanOrEqual(0);
		expect(firstPulseAt).toBeGreaterThan(holdAt);

		// The flight beat still plays, tile by tile, after the hold.
		expect(visited).toEqual([
			[0, 3],
			[0, 4],
		]);
	});

	it("orients each die cube to its rolled face after the tumble", async () => {
		const { choreo, dice } = rig();
		const dieOne = dice[0];
		const dieTwo = dice[1];
		if (!dieOne || !dieTwo) throw new Error("dice rig missing");

		const steps = [1, 2, 3, 4, 5, 6, 7, 8];
		await choreo.playTurn(0, movementTurn([5, 3], steps, 8), idleHooks);
		choreo.cancel();

		// Mirrors FACE_ANGLES in choreography.ts (x/y presentation degrees).
		const mod360 = (value: number): number => ((value % 360) + 360) % 360;
		const writtenAngles = (el: HTMLElement): { x: number; y: number } => {
			const style = el.style.transform;
			const rx = /rotateX\((-?[\d.]+)deg\)/.exec(style);
			const ry = /rotateY\((-?[\d.]+)deg\)/.exec(style);
			return {
				x: mod360(Number(rx?.[1] ?? "0")),
				y: mod360(Number(ry?.[1] ?? "0")),
			};
		};

		expect(writtenAngles(dieOne)).toEqual({ x: mod360(90), y: 0 }); // face 5
		expect(writtenAngles(dieTwo)).toEqual({ x: 0, y: mod360(-90) }); // face 3
	});
});
