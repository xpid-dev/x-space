/**
 * Space Monopoly — the canonical 28-space clockwise ring.
 *
 * Geometry-agnostic by contract: indices are rule invariants (corners at
 * 0/7/14/21), rendered grid coordinates are a view-layer concern so the board
 * can adapt to any screen aspect ratio. Pure TypeScript, no DOM/Svelte.
 */

import type { PropertySpace, SectorGroup, Space } from "./types";

export const BOARD_SIZE = 28;

/** Canonical corner indices — invariants of the game rules. */
export const EARTH_INDEX = 0;
export const WORMHOLE_ALPHA_INDEX = 7;
export const BLACK_HOLE_INDEX = 14;
export const WORMHOLE_BETA_INDEX = 21;

/** Earth Mission Grant paid when passing or landing on space 0. */
export const EARTH_GRANT = 200;

/** Fixed ring layout. Sides follow `2 property → galaxy → card → 2 property`. */
function property(index: number, name: string, group: SectorGroup, price: number): PropertySpace {
	return { index, name, kind: "property", group, price, rentTiers: rentTiersFor(price) };
}

/** Deterministic rent curve: base ≈ price/10 (rounded to 5 CR), scaled tiers. */
function rentTiersFor(price: number): readonly [number, number, number, number, number] {
	const base = Math.max(5, Math.round(price / 10 / 5) * 5);
	return [base, base * 5, base * 10, base * 15, base * 20];
}

export const BOARD: readonly Space[] = [
	// ——— South edge (bottom, traveling right → left) ———
	{ index: 0, name: "Earth", kind: "earth", grant: EARTH_GRANT },
	property(1, "Mercury", "inner-rock", 60),
	property(2, "Venus", "inner-rock", 100),
	{ index: 3, name: "Andromeda", kind: "galaxy", price: 200 },
	{ index: 4, name: "Cosmic Anomaly", kind: "card", deck: "anomaly" },
	property(5, "Mars", "red-frontier", 140),
	property(6, "Phobos", "red-frontier", 160),
	// ——— West edge (bottom → top) ———
	{ index: 7, name: "Wormhole Alpha", kind: "wormhole", destination: 21 },
	property(8, "Ceres", "asteroid-belt", 180),
	property(9, "Vesta", "asteroid-belt", 200),
	{ index: 10, name: "Whirlpool", kind: "galaxy", price: 200 },
	{ index: 11, name: "Subspace Transmission", kind: "card", deck: "subspace" },
	property(12, "Jupiter", "jovian-system", 240),
	property(13, "Europa", "jovian-system", 260),
	// ——— North edge (left → right) ———
	{ index: 14, name: "Black Hole", kind: "blackhole" },
	property(15, "Saturn", "ringed-sector", 300),
	property(16, "Titan", "ringed-sector", 320),
	{ index: 17, name: "Sombrero", kind: "galaxy", price: 200 },
	{ index: 18, name: "Cosmic Anomaly", kind: "card", deck: "anomaly" },
	property(19, "Uranus", "ice-giants", 360),
	property(20, "Neptune", "ice-giants", 380),
	// ——— East edge (top → bottom) ———
	{ index: 21, name: "Wormhole Beta", kind: "wormhole", destination: 7 },
	property(22, "Pluto", "kuiper-edge", 420),
	property(23, "Eris", "kuiper-edge", 440),
	{ index: 24, name: "Triangulum", kind: "galaxy", price: 200 },
	{ index: 25, name: "Subspace Transmission", kind: "card", deck: "subspace" },
	property(26, "Orbital Gateway", "home-orbit", 480),
	property(27, "The Moon", "home-orbit", 500),
];

if (BOARD.length !== BOARD_SIZE) {
	throw new Error(`Board must contain exactly ${BOARD_SIZE} spaces`);
}
