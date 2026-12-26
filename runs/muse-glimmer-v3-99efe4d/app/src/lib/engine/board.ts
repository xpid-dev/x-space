import type { Space } from "./types";

/**
 * The 28-space clockwise ring, starting at Earth (0) and travelling
 * bottom edge right→left, left edge bottom→top, top edge left→right,
 * right edge top→bottom. Corners: 0 Earth, 7 Wormhole Alpha,
 * 14 Black Hole, 21 Wormhole Beta.
 *
 * Each side follows the rhythm: property pair → Galaxy → Card → property pair.
 * Prices and rent tiers are documented M1 defaults (monotonic along the ring);
 * Milestone 2 owns the real economy curves.
 *
 * Geometry-agnostic by design: rendered grid coordinates are a view-layer
 * concern (see src/lib/components/board/geometry.ts).
 */

function prop(
	index: number,
	name: string,
	groupId: string,
	groupName: string,
	price: number,
	rentTiers: readonly number[],
	color: string,
) {
	return { kind: "property", index, name, groupId, groupName, price, rentTiers, color } as const;
}

function galaxy(index: number, name: string, price: number, rentByCount: readonly number[]) {
	return { kind: "galaxy", index, name, price, rentByCount } as const;
}

function card(index: number, name: string, deck: "anomaly" | "transmission") {
	return { kind: "card", index, name, deck } as const;
}

export const SPACES: readonly Space[] = [
	// Bottom edge (right → left): Earth → Inner Rock → Red Frontier
	{ kind: "corner", index: 0, name: "Earth", corner: "earth", tagline: "Grant +200" },
	prop(1, "Mercury", "inner-rock", "Inner Rock", 60, [2, 10, 30, 90, 160], "#e8e6df"),
	prop(2, "Venus", "inner-rock", "Inner Rock", 80, [4, 20, 60, 180, 320], "#f0b34a"),
	galaxy(3, "Andromeda", 200, [0, 25, 100, 200, 400]),
	card(4, "Cosmic Anomaly", "anomaly"),
	prop(5, "Mars", "red-frontier", "Red Frontier", 100, [6, 30, 90, 270, 450], "#e0633c"),
	prop(6, "Phobos", "red-frontier", "Red Frontier", 120, [8, 40, 100, 300, 500], "#ff7a52"),
	{
		kind: "corner",
		index: 7,
		name: "Wormhole Alpha",
		corner: "wormhole-alpha",
		tagline: "Warp → 21",
	},
	// Left edge (bottom → top): Asteroid Belt → Jovian System
	prop(8, "Ceres", "asteroid-belt", "Asteroid Belt", 140, [10, 50, 150, 450, 750], "#c9c2b4"),
	prop(9, "Vesta", "asteroid-belt", "Asteroid Belt", 160, [12, 60, 180, 500, 800], "#d8d2c2"),
	galaxy(10, "Whirlpool", 220, [0, 30, 120, 240, 480]),
	card(11, "Subspace Transmission", "transmission"),
	prop(12, "Jupiter", "jovian-system", "Jovian System", 180, [14, 70, 200, 550, 900], "#e0a86a"),
	prop(13, "Europa", "jovian-system", "Jovian System", 200, [16, 80, 220, 600, 1000], "#f4e3c2"),
	{ kind: "corner", index: 14, name: "Black Hole", corner: "black-hole", tagline: "Event Horizon" },
	// Top edge (left → right): Ringed Sector → Ice Giants
	prop(15, "Saturn", "ringed-sector", "Ringed Sector", 220, [18, 90, 250, 700, 1100], "#e8c97a"),
	prop(16, "Titan", "ringed-sector", "Ringed Sector", 240, [20, 100, 280, 750, 1200], "#f2d48a"),
	galaxy(17, "Sombrero", 240, [0, 35, 140, 280, 560]),
	card(18, "Cosmic Anomaly", "anomaly"),
	prop(19, "Uranus", "ice-giants", "Ice Giants", 260, [22, 110, 320, 850, 1350], "#7fd4d8"),
	prop(20, "Neptune", "ice-giants", "Ice Giants", 280, [24, 120, 350, 900, 1450], "#5aa8e8"),
	{
		kind: "corner",
		index: 21,
		name: "Wormhole Beta",
		corner: "wormhole-beta",
		tagline: "Warp → 7 · +200",
	},
	// Right edge (top → bottom): Kuiper Edge → Home Orbit
	prop(22, "Pluto", "kuiper-edge", "Kuiper Edge", 300, [26, 130, 380, 950, 1500], "#b9a8c9"),
	prop(23, "Eris", "kuiper-edge", "Kuiper Edge", 320, [28, 150, 420, 1050, 1650], "#cbb8de"),
	galaxy(24, "Triangulum", 260, [0, 40, 160, 320, 640]),
	card(25, "Subspace Transmission", "transmission"),
	prop(
		26,
		"Orbital Gateway",
		"home-orbit",
		"Home Orbit",
		340,
		[30, 160, 450, 1100, 1750],
		"#7be495",
	),
	prop(27, "The Moon", "home-orbit", "Home Orbit", 400, [35, 180, 500, 1200, 1900], "#dfe7ee"),
];

export function spaceAt(index: number): Space {
	if (!Number.isInteger(index) || index < 0 || index >= SPACES.length) {
		throw new RangeError(`space index out of range: ${index}`);
	}
	return SPACES[index];
}
