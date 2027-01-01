import type { GalaxySpace, PropertySpace, Space } from "./types";

export const BOARD_SIZE = 28;
export const EARTH_GRANT = 200;
export const BLACK_HOLE_ESCAPE_COST = 50;
export const STARTING_CREDITS = 1500;

function tiers(base: number): [number, number, number, number, number] {
	return [base, base * 2, base * 4, base * 6, base * 10];
}

function prop(
	index: number,
	name: string,
	sectorId: string,
	sectorLabel: string,
	price: number,
): PropertySpace {
	return {
		index,
		name,
		kind: "property",
		sectorId,
		sectorLabel,
		price,
		rentTiers: tiers(price / 10),
	};
}

function galaxy(index: number, name: string, sectorId: string, price: number): GalaxySpace {
	return {
		index,
		name,
		kind: "galaxy",
		sectorId,
		sectorLabel: "Galaxy",
		price,
		rentTiers: tiers(Math.round(price / 10)),
	};
}

/**
 * Fixed clockwise ring, indices 0–27. Each side follows
 * 2-property → Galaxy → Card → 2-property. Geometry is a view concern.
 */
export const SPACES: Space[] = [
	{ index: 0, name: "Earth", kind: "corner", corner: "earth" },
	prop(1, "Mercury", "inner-rock", "Inner Rock", 60),
	prop(2, "Venus", "inner-rock", "Inner Rock", 80),
	galaxy(3, "Andromeda", "galaxy-andromeda", 200),
	{ index: 4, name: "Cosmic Anomaly", kind: "card", deck: "anomaly" },
	prop(5, "Mars", "red-frontier", "Red Frontier", 100),
	prop(6, "Phobos", "red-frontier", "Red Frontier", 120),
	{ index: 7, name: "Wormhole Alpha", kind: "corner", corner: "wormhole-alpha" },
	prop(8, "Ceres", "asteroid-belt", "Asteroid Belt", 140),
	prop(9, "Vesta", "asteroid-belt", "Asteroid Belt", 160),
	galaxy(10, "Whirlpool", "galaxy-whirlpool", 200),
	{ index: 11, name: "Subspace Transmission", kind: "card", deck: "subspace" },
	prop(12, "Jupiter", "jovian-system", "Jovian System", 180),
	prop(13, "Europa", "jovian-system", "Jovian System", 200),
	{ index: 14, name: "Black Hole", kind: "corner", corner: "black-hole" },
	prop(15, "Saturn", "ringed-sector", "Ringed Sector", 220),
	prop(16, "Titan", "ringed-sector", "Ringed Sector", 240),
	galaxy(17, "Sombrero", "galaxy-sombrero", 220),
	{ index: 18, name: "Cosmic Anomaly", kind: "card", deck: "anomaly" },
	prop(19, "Uranus", "ice-giants", "Ice Giants", 260),
	prop(20, "Neptune", "ice-giants", "Ice Giants", 280),
	{ index: 21, name: "Wormhole Beta", kind: "corner", corner: "wormhole-beta" },
	prop(22, "Pluto", "kuiper-edge", "Kuiper Edge", 300),
	prop(23, "Eris", "kuiper-edge", "Kuiper Edge", 320),
	galaxy(24, "Triangulum", "galaxy-triangulum", 240),
	{ index: 25, name: "Subspace Transmission", kind: "card", deck: "subspace" },
	prop(26, "Orbital Gateway", "home-orbit", "Home Orbit", 350),
	prop(27, "The Moon", "home-orbit", "Home Orbit", 400),
];

export function getSpace(index: number): Space {
	const space = SPACES[index];
	if (!space) throw new RangeError(`Invalid space index: ${index}`);
	return space;
}
