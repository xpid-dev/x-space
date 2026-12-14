/**
 * Space Monopoly — 28-space board configuration.
 *
 * 8x8 perimeter, looping clockwise (increasing index) from Earth (0) at the
 * Bottom-Right corner, traveling left along the bottom row, up the left
 * column, right along the top row, and down the right column to The Moon (27).
 *
 * Sides: 0 = bottom row, 1 = left column, 2 = top row, 3 = right column.
 *
 * Coordinates are 0-indexed grid cells. The center 6x6 void is deliberately
 * absent — the board UI renders it as the command HUD.
 */

import type { Side, Space } from "./types";
import { BOARD_SIZE } from "./types";

const SIDE_OF = (row: number, col: number): Side => {
	if (row === 7) return 0;
	if (col === 0) return 1;
	if (row === 0) return 2;
	return 3;
};

const pos = (index: number): { row: number; col: number } => {
	if (index <= 7) return { row: 7, col: 7 - index }; // bottom row, right → left
	if (index <= 14) return { row: 14 - index, col: 0 }; // left column, bottom → top
	if (index <= 21) return { row: 0, col: index - 14 }; // top row, left → right
	return { row: index - 21, col: 7 }; // right column, top → bottom
};

export const EARTH_INDEX = 0;
export const WORMHOLE_ALPHA_INDEX = 7;
export const BLACK_HOLE_INDEX = 14;
export const WORMHOLE_BETA_INDEX = 21;
export const MOON_INDEX = 27;

/** Fixed constants (documented defaults, shared with the engine). */
export const STARTING_CREDITS = 1500;
export const EARTH_GRANT = 200;
export const FUEL_COST = 150;
export const WARP_DISTANCE = 14;

/** Colors. Property groups carry the classic pair-color; special spaces carry their own identity. */
const COLORS = {
	innerRock: "#94a3b8",
	redFrontier: "#ef4444",
	asteroidBelt: "#fb923c",
	jovianSystem: "#facc15",
	ringedSector: "#c084fc",
	iceGiants: "#38bdf8",
	kuiperEdge: "#34d399",
	homeOrbit: "#f472b6",
	galaxy: "#22d3ee",
	card: "#f59e0b",
	earth: "#4ade80",
	wormhole: "#8b5cf6",
	blackHole: "#fb7185",
} as const;

const prop = (
	index: number,
	name: string,
	shortName: string,
	group: string,
	price: number,
	accent: string,
): Space => {
	const { row, col } = pos(index);
	// Rent tiers: [base, outpost 1, outpost 3, starbase] — scalar multiples of price.
	const rent: [number, number, number, number] = [
		Math.round(price * 0.33),
		Math.round(price * 0.66),
		Math.round(price * 1.1),
		Math.round(price * 1.7),
	];
	return {
		id: index,
		row,
		col,
		name,
		shortName,
		kind: "property",
		side: SIDE_OF(row, col),
		accent,
		group,
		price,
		rent,
	};
};

const galaxy = (index: number, name: string, shortName: string): Space => {
	const { row, col } = pos(index);
	return {
		id: index,
		row,
		col,
		name,
		shortName,
		kind: "galaxy",
		side: SIDE_OF(row, col),
		accent: COLORS.galaxy,
		// Rent scales with how many Galaxies the owner controls (1..4).
		rentByOwnership: [25, 50, 100, 200],
	};
};

const card = (
	index: number,
	name: string,
	shortName: string,
	deck: "cosmic-anomaly" | "subspace-transmission",
	flavor: string,
): Space => {
	const { row, col } = pos(index);
	return {
		id: index,
		row,
		col,
		name,
		shortName,
		kind: "card",
		side: SIDE_OF(row, col),
		accent: COLORS.card,
		deck,
		flavor,
	};
};

const wormhole = (index: number, name: string, shortName: string, warpTarget: number): Space => {
	const { row, col } = pos(index);
	return {
		id: index,
		row,
		col,
		name,
		shortName,
		kind: "wormhole",
		side: SIDE_OF(row, col),
		accent: COLORS.wormhole,
		warpTarget,
	};
};

export const SPACES: Space[] = [
	// 0 — Earth (GO)
	{
		id: 0,
		row: 7,
		col: 7,
		name: "Earth",
		shortName: "Earth",
		kind: "go",
		side: 0,
		accent: COLORS.earth,
		grant: EARTH_GRANT,
	},
	// Bottom row side (1-6): Inner Rock pair → Andromeda → Cosmic Anomaly → Red Frontier pair
	prop(1, "Mercury", "Mercury", "Inner Rock", 60, COLORS.innerRock),
	prop(2, "Venus", "Venus", "Inner Rock", 80, COLORS.innerRock),
	galaxy(3, "Andromeda", "Andromeda"),
	card(4, "Cosmic Anomaly", "Anomaly", "cosmic-anomaly", "A flare tears open a rift in spacetime."),
	prop(5, "Mars", "Mars", "Red Frontier", 100, COLORS.redFrontier),
	prop(6, "Phobos", "Phobos", "Red Frontier", 110, COLORS.redFrontier),
	// 7 — Wormhole Alpha
	wormhole(7, "Wormhole Alpha", "Wormhole Alpha", WORMHOLE_BETA_INDEX),
	// Left column (8-13): Asteroid Belt pair → Whirlpool → Subspace Transmission → Jovian System pair
	prop(8, "Ceres", "Ceres", "Asteroid Belt", 140, COLORS.asteroidBelt),
	prop(9, "Vesta", "Vesta", "Asteroid Belt", 160, COLORS.asteroidBelt),
	galaxy(10, "Whirlpool", "Whirlpool"),
	card(
		11,
		"Subspace Transmission",
		"Transmission",
		"subspace-transmission",
		"A ghost signal drifts across the subspace.",
	),
	prop(12, "Jupiter", "Jupiter", "Jovian System", 200, COLORS.jovianSystem),
	prop(13, "Europa", "Europa", "Jovian System", 230, COLORS.jovianSystem),
	// 14 — Black Hole (Jail)
	{
		id: 14,
		row: 0,
		col: 0,
		name: "Black Hole",
		shortName: "Black Hole",
		kind: "blackhole",
		side: 1,
		accent: COLORS.blackHole,
		fuelCost: FUEL_COST,
	},
	// Top row (15-20): Ringed Sector pair → Sombrero → Cosmic Anomaly → Ice Giants pair
	prop(15, "Saturn", "Saturn", "Ringed Sector", 260, COLORS.ringedSector),
	prop(16, "Titan", "Titan", "Ringed Sector", 300, COLORS.ringedSector),
	galaxy(17, "Sombrero", "Sombrero"),
	card(
		18,
		"Cosmic Anomaly",
		"Anomaly",
		"cosmic-anomaly",
		"Gravity wells collapse into a crescent flare.",
	),
	prop(19, "Uranus", "Uranus", "Ice Giants", 340, COLORS.iceGiants),
	prop(20, "Neptune", "Neptune", "Ice Giants", 380, COLORS.iceGiants),
	// 21 — Wormhole Beta
	wormhole(21, "Wormhole Beta", "Wormhole Beta", WORMHOLE_ALPHA_INDEX),
	// Right column (22-27): Kuiper Edge pair → Triangulum → Subspace Transmission → Home Orbit pair
	prop(22, "Pluto", "Pluto", "Kuiper Edge", 430, COLORS.kuiperEdge),
	prop(23, "Eris", "Eris", "Kuiper Edge", 480, COLORS.kuiperEdge),
	galaxy(24, "Triangulum", "Triangulum"),
	card(
		25,
		"Subspace Transmission",
		"Transmission",
		"subspace-transmission",
		"An antique beacon unlocks a narrow frequency window.",
	),
	prop(26, "Orbital Gateway", "Gateway", "Home Orbit", 560, COLORS.homeOrbit),
	// 27 — The Moon (Home Orbit)
	prop(27, "The Moon", "The Moon", "Home Orbit", 640, COLORS.homeOrbit),
];

if (SPACES.length !== BOARD_SIZE) {
	throw new Error(`Board must have exactly ${BOARD_SIZE} spaces; got ${SPACES.length}`);
}

export const SPACE_BY_INDEX: readonly Space[] = SPACES;

/** The Black Hole space carries the fuel cost used by the engine. */
export const BLACK_HOLE_SPACE = SPACE_BY_INDEX[BLACK_HOLE_INDEX] as Space & { fuelCost: number };

/** Earth space carries the grant amount used by the engine. */
export const EARTH_SPACE = SPACE_BY_INDEX[EARTH_INDEX] as Space & { grant: number };

/** All card spaces (decks reference these). */
export const CARD_SPACES = SPACES.filter((s) => s.kind === "card");

/** Groups by color pair — used for system bonus bookkeeping later. */
export const PROPERTY_GROUPS: Record<string, number[]> = {};
for (const s of SPACES) {
	if (s.kind === "property") {
		if (!PROPERTY_GROUPS[s.group]) PROPERTY_GROUPS[s.group] = [];
		PROPERTY_GROUPS[s.group].push(s.id);
	}
}
