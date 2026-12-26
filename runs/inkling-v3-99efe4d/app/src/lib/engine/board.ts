import type { CardSpace, CornerSpace, GalaxySpace, PropertySpace, Space } from "./types";

/**
 * The 28-space clockwise ring, corners at 0 / 7 / 14 / 21, in ring order.
 * This file is the single source of truth for the board's content:
 * geometry (rendered cells) is a view-layer concern and lives elsewhere.
 */

export const BOARD_SIZE = 28;

export const EARTH_INDEX = 0;
export const WORMHOLE_ALPHA_INDEX = 7;
export const BLACK_HOLE_INDEX = 14;
export const WORMHOLE_BETA_INDEX = 21;
export const THE_MOON_INDEX = 27;

/** Credits granted for touching Earth (GO) — passing or landing. */
export const EARTH_CREDITS = 200;

export const PROPERTY_GROUPS = [
	"Inner Rock",
	"Red Frontier",
	"Asteroid Belt",
	"Jovian System",
	"Ringed Sector",
	"Ice Giants",
	"Kuiper Edge",
	"Home Orbit",
] as const;

export const GALAXY_GROUPS = ["Andromeda", "Whirlpool", "Sombrero", "Triangulum"] as const;

function property(
	index: number,
	name: string,
	group: string,
	basePrice: number,
	rentTiers: number[],
): PropertySpace {
	return { type: "property", index, name, group, basePrice, rentTiers };
}

function galaxy(index: number, group: string): GalaxySpace {
	return { type: "galaxy", index, name: group, group };
}

function card(index: number, deck: "anomaly" | "transmission"): CardSpace {
	const name = deck === "anomaly" ? "Cosmic Anomaly" : "Subspace Transmission";
	return { type: "card", index, name, deck };
}

function corner(index: number, mechanic: CornerSpace["mechanic"], name: string): CornerSpace {
	return { type: "corner", index, name, mechanic };
}

export const BOARD: readonly Space[] = [
	// 0 — Earth (GO). Bottom-right corner.
	corner(0, "earth", "Earth"),
	// 1–6 — bottom edge (right → left), Inner Rock pair + Red Frontier pair.
	property(1, "Mercury", "Inner Rock", 120, [20, 45, 90]),
	property(2, "Venus", "Inner Rock", 130, [25, 50, 100]),
	galaxy(3, "Andromeda"),
	card(4, "anomaly"),
	property(5, "Mars", "Red Frontier", 150, [30, 60, 120]),
	property(6, "Phobos", "Red Frontier", 160, [35, 65, 130]),
	// 7 — Wormhole Alpha. Bottom-left corner.
	corner(7, "wormhole-alpha", "Wormhole Alpha"),
	// 8–13 — left edge (bottom → top), Asteroid Belt pair + Jovian pair.
	property(8, "Ceres", "Asteroid Belt", 110, [22, 48, 95]),
	property(9, "Vesta", "Asteroid Belt", 115, [26, 52, 105]),
	galaxy(10, "Whirlpool"),
	card(11, "transmission"),
	property(12, "Jupiter", "Jovian System", 170, [32, 62, 125]),
	property(13, "Europa", "Jovian System", 185, [38, 72, 140]),
	// 14 — Black Hole (jail). Top-left corner.
	corner(14, "black-hole", "Black Hole"),
	// 15–20 — top edge (left → right), Ringed pair + Ice Giants pair.
	property(15, "Saturn", "Ringed Sector", 190, [40, 78, 155]),
	property(16, "Titan", "Ringed Sector", 195, [42, 80, 160]),
	galaxy(17, "Sombrero"),
	card(18, "anomaly"),
	property(19, "Uranus", "Ice Giants", 210, [45, 85, 170]),
	property(20, "Neptune", "Ice Giants", 225, [50, 95, 190]),
	// 21 — Wormhole Beta. Top-right corner.
	corner(21, "wormhole-beta", "Wormhole Beta"),
	// 22–27 — right edge (top → bottom), Kuiper pair + Home Orbit pair.
	property(22, "Pluto", "Kuiper Edge", 230, [55, 100, 200]),
	property(23, "Eris", "Kuiper Edge", 240, [58, 105, 210]),
	galaxy(24, "Triangulum"),
	card(25, "transmission"),
	property(26, "Orbital Gateway", "Home Orbit", 260, [60, 110, 225]),
	property(27, "The Moon", "Home Orbit", 270, [62, 115, 230]),
];

export const BOARD_INDEX_MAP: ReadonlyMap<number, Space> = new Map(BOARD.map((s) => [s.index, s]));

/** Canonical property group colors (view-layer tints, board data source here). */
export const PROPERTY_GROUP_COLORS: Record<string, string> = {
	"Inner Rock": "#f59e0b",
	"Red Frontier": "#fb7185",
	"Asteroid Belt": "#a3a3a3",
	"Jovian System": "#f97316",
	"Ringed Sector": "#facc15",
	"Ice Giants": "#22d3ee",
	"Kuiper Edge": "#c084fc",
	"Home Orbit": "#4ade80",
};

/** All property indices (16), in ring order. Quick Start deals from this list. */
export const PROPERTY_INDICES: readonly number[] = BOARD.filter((s) => s.type === "property").map(
	(s) => s.index,
);
