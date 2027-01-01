import type { GalaxySpace, PropertySpace, SectorId, Space } from "./types";

/** Rent schedule derived from price: [base, pair, 1, 2, 3 outposts/starbase]. */
function tiers(price: number): number[] {
	return [
		Math.round(price * 0.12),
		Math.round(price * 0.24),
		Math.round(price * 0.55),
		Math.round(price * 1.4),
		Math.round(price * 2.8),
	];
}

function property(
	index: number,
	name: string,
	sector: string,
	sectorId: SectorId,
	price: number,
): PropertySpace {
	return { index, kind: "property", name, sector, sectorId, price, rentTiers: tiers(price) };
}

function galaxy(index: number, name: string): GalaxySpace {
	return { index, kind: "galaxy", name, price: 200, rentTiers: tiers(200) };
}

/**
 * The 28-space clockwise ring. Index order is a rules invariant; rendered
 * geometry is a view-layer concern (see components/board/boardLayout.ts).
 * Each side: 2 properties -> Galaxy -> Card -> 2 properties, then a corner.
 */
export const BOARD: readonly Space[] = [
	{ index: 0, kind: "earth", name: "Earth" },
	property(1, "Mercury", "Inner Rock", "inner-rock", 60),
	property(2, "Venus", "Inner Rock", "inner-rock", 60),
	galaxy(3, "Andromeda"),
	{ index: 4, kind: "anomaly", name: "Cosmic Anomaly", deck: "anomaly" },
	property(5, "Mars", "Red Frontier", "red-frontier", 100),
	property(6, "Phobos", "Red Frontier", "red-frontier", 100),
	{ index: 7, kind: "wormhole", name: "Wormhole Alpha", warpTo: 21 },
	property(8, "Ceres", "Asteroid Belt", "asteroid-belt", 120),
	property(9, "Vesta", "Asteroid Belt", "asteroid-belt", 120),
	galaxy(10, "Whirlpool"),
	{ index: 11, kind: "subspace", name: "Subspace Transmission", deck: "subspace" },
	property(12, "Jupiter", "Jovian System", "jovian-system", 140),
	property(13, "Europa", "Jovian System", "jovian-system", 140),
	{ index: 14, kind: "blackhole", name: "Black Hole" },
	property(15, "Saturn", "Ringed Sector", "ringed-sector", 160),
	property(16, "Titan", "Ringed Sector", "ringed-sector", 160),
	galaxy(17, "Sombrero"),
	{ index: 18, kind: "anomaly", name: "Cosmic Anomaly", deck: "anomaly" },
	property(19, "Uranus", "Ice Giants", "ice-giants", 180),
	property(20, "Neptune", "Ice Giants", "ice-giants", 180),
	{ index: 21, kind: "wormhole", name: "Wormhole Beta", warpTo: 7 },
	property(22, "Pluto", "Kuiper Edge", "kuiper-edge", 200),
	property(23, "Eris", "Kuiper Edge", "kuiper-edge", 200),
	galaxy(24, "Triangulum"),
	{ index: 25, kind: "subspace", name: "Subspace Transmission", deck: "subspace" },
	property(26, "Orbital Gateway", "Home Orbit", "home-orbit", 220),
	property(27, "The Moon", "Home Orbit", "home-orbit", 240),
];

export function spaceAt(index: number): Space {
	const space = BOARD[index];
	if (!space) throw new RangeError(`No space at index ${index}`);
	return space;
}
