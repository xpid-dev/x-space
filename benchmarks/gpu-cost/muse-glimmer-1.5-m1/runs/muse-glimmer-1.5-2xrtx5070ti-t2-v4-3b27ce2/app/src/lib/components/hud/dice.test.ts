import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Read the sources directly: Vitest stubs CSS imports (dice.css?raw is empty).
const diceCss = readFileSync(new URL("./dice.css", import.meta.url), "utf8");
const diceCube = readFileSync(new URL("./DiceCube.svelte", import.meta.url), "utf8");

// Regression guard for REV-1/QA-1: each dice-tumble keyframe's 100% endpoint
// must be congruent (mod 360) to the face's settled FACE_ROTATIONS transform,
// or the fill-forwards hold shows the wrong face until choreography finish.
function mod360(deg: number): number {
	return ((deg % 360) + 360) % 360;
}

describe("dice tumble endpoints", () => {
	it("every tumble 100% keyframe settles on its FACE_ROTATIONS face (mod 360)", () => {
		const settled = new Map<number, { x: number; y: number }>();
		const facePattern = /(\d+):\s*"rotateX\((-?\d+)deg\)\s*rotateY\((-?\d+)deg\)"/g;
		for (const m of diceCube.matchAll(facePattern)) {
			settled.set(Number(m[1]), { x: Number(m[2]), y: Number(m[3]) });
		}
		expect([...settled.keys()].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6]);

		for (let face = 1; face <= 6; face += 1) {
			const start = diceCss.indexOf(`@keyframes dice-tumble-${face} `);
			expect(start, `dice-tumble-${face} keyframes`).toBeGreaterThanOrEqual(0);
			const rest = diceCss.slice(start);
			const end = rest.search(/\n@keyframes|\n\.dice-tumbling/);
			const block = end === -1 ? rest : rest.slice(0, end);
			const endpoint = /100%\s*\{[^}]*rotateX\((-?\d+)deg\)\s*rotateY\((-?\d+)deg\)/.exec(block);
			expect(endpoint, `dice-tumble-${face} 100% transform`).not.toBeNull();
			const target = settled.get(face);
			expect(target).toBeDefined();
			expect(mod360(Number(endpoint?.[1]))).toBe(mod360(target?.x ?? Number.NaN));
			expect(mod360(Number(endpoint?.[2]))).toBe(mod360(target?.y ?? Number.NaN));
		}
	});
});
