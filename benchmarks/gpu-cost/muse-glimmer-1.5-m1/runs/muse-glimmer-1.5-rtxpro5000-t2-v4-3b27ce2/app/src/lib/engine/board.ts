import type { Space } from "./types";

export const BOARD_SIZE = 28;
export const STARTING_CREDITS = 1500;
export const EARTH_GRANT = 200;
export const WORMHOLE_SHIFT = 14;
export const BLACK_HOLE_ESCAPE_COST = 50;
export const BLACK_HOLE_AUTO_PAY_TURNS = 3;

function property(index: number, name: string, colorGroup: string, basePrice: number): Space {
	// Tiers: base, pair-bonus 2x, outpost 1 (4x), outpost 2 (7x), outpost 3 (10x), starbase (16x).
	return {
		index,
		kind: "property",
		name,
		colorGroup,
		basePrice,
		rentTiers: [
			basePrice,
			basePrice * 2,
			basePrice * 4,
			basePrice * 7,
			basePrice * 10,
			basePrice * 16,
		],
	};
}

function galaxy(index: number, name: string, basePrice: number): Space {
	// Galaxy rent scales with how many galaxies the owner controls (1..4).
	return { index, kind: "galaxy", name, basePrice, rentTiers: [25, 50, 100, 200] };
}

export const BOARD: Space[] = [
	{ index: 0, kind: "earth", name: "Earth" },
	property(1, "Mercury", "Inner Rock", 60),
	property(2, "Venus", "Inner Rock", 60),
	galaxy(3, "Andromeda", 200),
	{ index: 4, kind: "anomaly", name: "Cosmic Anomaly" },
	property(5, "Mars", "Red Frontier", 100),
	property(6, "Phobos", "Red Frontier", 100),
	{ index: 7, kind: "wormhole", name: "Wormhole Alpha", destination: 21 },
	property(8, "Ceres", "Asteroid Belt", 120),
	property(9, "Vesta", "Asteroid Belt", 120),
	galaxy(10, "Whirlpool", 200),
	{ index: 11, kind: "subspace", name: "Subspace Transmission" },
	property(12, "Jupiter", "Jovian System", 140),
	property(13, "Europa", "Jovian System", 140),
	{ index: 14, kind: "blackhole", name: "Black Hole" },
	property(15, "Saturn", "Ringed Sector", 160),
	property(16, "Titan", "Ringed Sector", 160),
	galaxy(17, "Sombrero", 200),
	{ index: 18, kind: "anomaly", name: "Cosmic Anomaly" },
	property(19, "Uranus", "Ice Giants", 180),
	property(20, "Neptune", "Ice Giants", 180),
	{ index: 21, kind: "wormhole", name: "Wormhole Beta", destination: 7 },
	property(22, "Pluto", "Kuiper Edge", 200),
	property(23, "Eris", "Kuiper Edge", 200),
	galaxy(24, "Triangulum", 200),
	{ index: 25, kind: "subspace", name: "Subspace Transmission" },
	property(26, "Orbital Gateway", "Home Orbit", 220),
	property(27, "The Moon", "Home Orbit", 240),
];

export function spaceAt(index: number): Space {
	const space = BOARD[((index % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE];
	if (!space) throw new RangeError(`Unknown space index: ${index}`);
	return space;
}
