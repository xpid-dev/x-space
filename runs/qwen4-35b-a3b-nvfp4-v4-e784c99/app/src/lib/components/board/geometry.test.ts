import { describe, expect, it } from "vitest";
import { BOARD } from "$lib/engine/board";
import {
	COMPACT_BASE,
	computeMetrics,
	ringToCell,
	tileDisplayName,
	tileReadout,
	tileType,
} from "./geometry";

/**
 * QA-1 regression: at phone width (390×844, stack mode) every tile must keep
 * its full label set — index, ribbon, emblem, name, price/readout — with
 * legible type. The old compact tier dropped emblem/readout and clamped the
 * name to ~6.5px; these tests pin the legibility floors and the one-line
 * aliases that make them achievable.
 */

// Phone board screen: 390px viewport, 4px side padding, 63dvh stacked ring.
const PHONE_RING_W = 390 - 8;
const PHONE_RING_H = Math.round(0.63 * 844);
// Desktop ring-mode board (1440×900 screen, 8px padding).
const DESKTOP_RING_W = 1440 - 16;
const DESKTOP_RING_H = 900 - 32;
// Tablet stack board (768×1024, 6px padding, 64dvh ring): roomy-but-short
// cells — the QA-2 ribbon-slicing geometry.
const TABLET_RING_W = 768 - 12;
const TABLET_RING_H = Math.round(0.64 * 1024);

describe("computeMetrics", () => {
	it("tightens the gap and dock on phone-width rings", () => {
		const m = computeMetrics(PHONE_RING_W, PHONE_RING_H);
		expect(m.gap).toBe(3);
		expect(m.base).toBeLessThan(COMPACT_BASE); // compact tier engages
		expect(m.vertical).toBe(true);
		expect(m.shipSize).toBeGreaterThanOrEqual(12);
	});

	it("keeps roomy desktop geometry untouched", () => {
		const m = computeMetrics(DESKTOP_RING_W, DESKTOP_RING_H);
		expect(m.gap).toBe(5);
		expect(m.base).toBeGreaterThanOrEqual(COMPACT_BASE);
		expect(m.vertical).toBe(false);
	});
});

describe("tileType — legibility floors at phone width (QA-1)", () => {
	const m = computeMetrics(PHONE_RING_W, PHONE_RING_H);
	// Vertical tiles rotate: the type axis is the cell height.
	const contentW = m.vertical ? m.cellH : m.cellW;
	const contentH = m.vertical ? m.cellW : m.cellH;

	it.each(BOARD.map((s) => [s.index, s] as const))(
		"tile %i keeps name ≥7.5px, readout ≥6.8px, index ≥7px",
		(_index, space) => {
			const name = tileDisplayName(space, true);
			const readout = tileReadout(space, true);
			const type = tileType(m.base, contentW, contentH, name, readout);
			expect(type.compact).toBe(true);
			expect(type.nameFs).toBeGreaterThanOrEqual(7.5);
			expect(type.microFs).toBeGreaterThanOrEqual(6.8);
			expect(type.indexFs).toBeGreaterThanOrEqual(7);
			// One-line guarantee: the whole name must fit the available width
			// (8px body padding + 2px tile border), using measured glyph advances.
			expect(name.length * 0.71 * type.nameFs).toBeLessThanOrEqual(contentW - 10 + 0.01);
			expect(readout.length * 0.68 * type.microFs).toBeLessThanOrEqual(contentW - 10 + 0.01);
		},
	);

	it("never hides the readout row (microFs > 0) at any size", () => {
		const desktop = computeMetrics(DESKTOP_RING_W, DESKTOP_RING_H);
		const dContentW = desktop.vertical ? desktop.cellH : desktop.cellW;
		const dContentH = desktop.vertical ? desktop.cellW : desktop.cellH;
		for (const space of BOARD) {
			const type = tileType(
				desktop.base,
				dContentW,
				dContentH,
				tileDisplayName(space, false),
				tileReadout(space, false),
			);
			expect(type.microFs).toBeGreaterThan(0);
			expect(type.nameFs).toBeGreaterThan(0);
		}
	});

	it("shrinks the readout monotonically as the string grows", () => {
		const short = tileType(m.base, contentW, contentH, "MARS", "220 CR");
		const long = tileType(m.base, contentW, contentH, "MARS", "SINGULARITY");
		expect(long.microFs).toBeLessThan(short.microFs);
	});
});

describe("tileType — vertical stack fits the tile body (QA-2)", () => {
	it("keeps the name + readout stack inside the body budget at tablet size", () => {
		const m = computeMetrics(TABLET_RING_W, TABLET_RING_H);
		expect(m.base).toBeGreaterThanOrEqual(COMPACT_BASE); // roomy tier
		expect(m.vertical).toBe(false);
		for (const space of BOARD) {
			const type = tileType(
				m.base,
				m.cellW,
				m.cellH,
				tileDisplayName(space, false),
				tileReadout(space, false),
			);
			// The stack must fit the reclaimed body budget — no ribbon slicing.
			expect(type.stackH).toBeLessThanOrEqual(type.budgetH + 0.01);
			// Legibility floors hold at tablet size too.
			expect(type.nameFs).toBeGreaterThanOrEqual(7.5);
			expect(type.microFs).toBeGreaterThanOrEqual(7);
		}
		// The worst QA-2 tiles engage the reclaimed short chrome. Two-word
		// names that fit legibly lock to one line (nowrap), so only the
		// wormhole corners — tall names in tight side cells — still need it.
		for (const index of [7, 21]) {
			const space = BOARD[index];
			if (!space) throw new Error(`missing tile ${index}`);
			const type = tileType(
				m.base,
				m.cellW,
				m.cellH,
				tileDisplayName(space, false),
				tileReadout(space, false),
			);
			expect(type.short, `tile ${index} should use short chrome`).toBe(true);
		}
	});

	it("leaves roomy desktop cells on the standard chrome", () => {
		const m = computeMetrics(DESKTOP_RING_W, DESKTOP_RING_H);
		const contentW = m.vertical ? m.cellH : m.cellW;
		const contentH = m.vertical ? m.cellW : m.cellH;
		for (const space of BOARD) {
			const type = tileType(
				m.base,
				contentW,
				contentH,
				tileDisplayName(space, false),
				tileReadout(space, false),
			);
			expect(type.short).toBe(false);
			expect(type.stackH).toBeLessThanOrEqual(type.budgetH + 0.01);
		}
	});
});

describe("tileDisplayName / tileReadout — compact one-line aliases", () => {
	it("aliases only the over-long names on compact tiles", () => {
		expect(tileDisplayName({ name: "Subspace Transmission", kind: "card", index: 11 }, true)).toBe(
			"TX RELAY",
		);
		expect(tileDisplayName({ name: "Cosmic Anomaly", kind: "card", index: 4 }, true)).toBe(
			"ANOMALY",
		);
		expect(tileDisplayName({ name: "Orbital Gateway", kind: "property", index: 26 }, true)).toBe(
			"GATEWAY",
		);
		// Roomy tiles keep canonical copy.
		expect(tileDisplayName({ name: "Subspace Transmission", kind: "card", index: 11 }, false)).toBe(
			"SUBSPACE TRANSMISSION",
		);
	});

	it("keeps wormhole designations and target readouts", () => {
		expect(tileDisplayName({ name: "Wormhole Alpha", kind: "wormhole", index: 7 }, true)).toBe(
			"WORMHOLE α",
		);
		expect(tileDisplayName({ name: "Wormhole Beta", kind: "wormhole", index: 21 }, true)).toBe(
			"WORMHOLE β",
		);
		expect(tileReadout({ kind: "wormhole", target: 21 }, true)).toBe("WARP → 21");
	});

	it("shortens the readout row on compact tiles", () => {
		expect(tileReadout({ kind: "earth" }, true)).toBe("+200 CR");
		// QA-2: diegetic copy — the legacy "GO" term is gone.
		expect(tileReadout({ kind: "earth" }, false)).toBe("DOCK · +200 CR");
		// QA-4: card readouts never repeat the tile name's head-word.
		expect(tileReadout({ kind: "card", deck: "anomaly" }, false)).toBe("DRAW A CARD");
		expect(tileReadout({ kind: "card", deck: "transmission" }, false)).toBe("DRAW A CARD");
		expect(tileReadout({ kind: "card", deck: "anomaly" }, true)).toBe("DRAW CARD");
		expect(tileReadout({ kind: "blackhole" }, true)).toBe("SINGULARITY");
		expect(tileReadout({ kind: "blackhole" }, false)).toBe("EVENT HORIZON");
		expect(tileReadout({ kind: "property", price: 220 }, true)).toBe("220 CR");
	});
});

describe("ringToCell — unchanged invariant", () => {
	it("maps corners and wraps", () => {
		expect(ringToCell(0)).toEqual({ row: 7, col: 7 });
		expect(ringToCell(7)).toEqual({ row: 7, col: 0 });
		expect(ringToCell(14)).toEqual({ row: 0, col: 0 });
		expect(ringToCell(21)).toEqual({ row: 0, col: 7 });
		expect(ringToCell(28)).toEqual(ringToCell(0));
	});
});
