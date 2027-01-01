import type { PropertySpace, RosterEntry, Space } from "./types";

export const BOARD_SIZE = 28;
export const STARTING_CREDITS = 1500;
export const EARTH_GRANT = 200;
export const BLACK_HOLE_FUEL_COST = 50;
export const WORMHOLE_DISTANCE = 14;

export const EARTH_INDEX = 0;
export const WORMHOLE_ALPHA_INDEX = 7;
export const BLACK_HOLE_INDEX = 14;
export const WORMHOLE_BETA_INDEX = 21;

export const DEFAULT_ROSTER: readonly RosterEntry[] = [
	{ name: "Cmdr. Reyes", hull: "vanguard", color: "#4be1ff" },
	{ name: "Cmdr. Okafor", hull: "cassini", color: "#4fe3a5" },
	{ name: "Cmdr. Chen", hull: "helios", color: "#ffb84d" },
	{ name: "Cmdr. Petrova", hull: "aegis", color: "#ff5c77" },
] as const;

function property(
	index: number,
	name: string,
	sector: PropertySpace["sector"],
	price: number,
): PropertySpace {
	return {
		index,
		kind: "property",
		name,
		sector,
		price,
		// Base / pair-bonus / Outpost 1 / Outpost 2 / Outpost 3 tiers (Starbase in M2).
		rentTiers: [
			Math.round(price * 0.5),
			price,
			Math.round(price * 2),
			Math.round(price * 4),
			Math.round(price * 6),
		],
	};
}

function galaxy(index: number, name: string, price: number, shortName?: string): Space {
	return {
		index,
		kind: "galaxy",
		name,
		...(shortName ? { shortName } : {}),
		price,
		// Rent by number of Galaxies owned (1..4).
		rentTiers: [
			Math.round(price * 0.25),
			Math.round(price * 0.75),
			Math.round(price * 1.25),
			price * 2,
		],
	};
}

/** 28 spaces, clockwise 0-27. Rendered geometry is a view-layer concern. */
export const SPACES: readonly Space[] = [
	{ index: 0, kind: "corner", name: "Earth", corner: "earth" },
	property(1, "Mercury", "inner-rock", 60),
	property(2, "Venus", "inner-rock", 80),
	galaxy(3, "Andromeda", 200, "M31"),
	{ index: 4, kind: "card", name: "Cosmic Anomaly", deck: "anomaly" },
	property(5, "Mars", "red-frontier", 100),
	property(6, "Phobos", "red-frontier", 120),
	{ index: 7, kind: "corner", name: "Wormhole Alpha", corner: "wormhole-alpha" },
	property(8, "Ceres", "asteroid-belt", 140),
	property(9, "Vesta", "asteroid-belt", 160),
	galaxy(10, "Whirlpool", 240, "M51"),
	{
		index: 11,
		kind: "card",
		name: "Subspace Transmission",
		shortName: "Subspace",
		deck: "subspace",
	},
	property(12, "Jupiter", "jovian-system", 180),
	property(13, "Europa", "jovian-system", 200),
	{ index: 14, kind: "corner", name: "Black Hole", corner: "black-hole" },
	property(15, "Saturn", "ringed-sector", 220),
	property(16, "Titan", "ringed-sector", 240),
	galaxy(17, "Sombrero", 280, "M104"),
	{ index: 18, kind: "card", name: "Cosmic Anomaly", deck: "anomaly" },
	property(19, "Uranus", "ice-giants", 260),
	property(20, "Neptune", "ice-giants", 280),
	{ index: 21, kind: "corner", name: "Wormhole Beta", corner: "wormhole-beta" },
	property(22, "Pluto", "kuiper-edge", 300),
	property(23, "Eris", "kuiper-edge", 320),
	galaxy(24, "Triangulum", 320, "M33"),
	{
		index: 25,
		kind: "card",
		name: "Subspace Transmission",
		shortName: "Subspace",
		deck: "subspace",
	},
	property(26, "Orbital Gateway", "home-orbit", 360),
	property(27, "The Moon", "home-orbit", 400),
];

export function spaceAt(index: number): Space {
	const space = SPACES[index];
	if (!space) throw new RangeError(`No space at index ${index}`);
	return space;
}
