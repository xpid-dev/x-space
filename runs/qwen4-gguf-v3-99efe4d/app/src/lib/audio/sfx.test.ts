/**
 * Audio-layer unit test (M4): the synth layer must be a safe no-op in the
 * headless Node environment (no window, no AudioContext) — every kind is
 * callable without throwing so store actions can wire SFX unconditionally.
 */
import { describe, expect, it } from "vitest";
import { playSfx, type SfxKind } from "./sfx";

const KINDS: readonly SfxKind[] = [
	"dice",
	"step",
	"warp",
	"blackhole",
	"credits",
	"outpost",
	"click",
];

describe("playSfx", () => {
	it("is a safe no-op without a browser audio stack", () => {
		for (const kind of KINDS) {
			expect(() => playSfx(kind)).not.toThrow();
		}
	});
});
