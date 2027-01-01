import type { GalaxySpace, PropertySpace, SectorId, Space } from "./types";

/** Provisional M1 rent curve: [base, 1 outpost, 2, 3, starbase]. */
function rentTiers(price: number): PropertySpace["rentTiers"] {
	return [Math.round(price / 2), price, price * 2, price * 3, price * 5] as const;
}

function prop(index: number, name: string, colorGroup: SectorId, basePrice: number): PropertySpace {
	return { index, name, kind: "property", colorGroup, basePrice, rentTiers: rentTiers(basePrice) };
}

function galaxy(index: number, name: string, basePrice: number): GalaxySpace {
	return {
		index,
		name,
		kind: "galaxy",
		basePrice,
		rentByGalaxies: [50, 150, 300, 450] as const,
	};
}

/**
 * The 28-space clockwise ring. Index === array position; corners at 0/7/14/21.
 * Each side: property pair, galaxy, card, property pair. Prices ascend to
 * The Moon (400). Geometry is view-layer only — this file is ring order only.
 */
export const BOARD: readonly Space[] = [
	{ index: 0, name: "Earth", kind: "earth" },
	prop(1, "Mercury", "inner-rock", 60),
	prop(2, "Venus", "inner-rock", 80),
	galaxy(3, "Andromeda", 200),
	{ index: 4, name: "Cosmic Anomaly", kind: "anomaly", deck: "anomaly" },
	prop(5, "Mars", "red-frontier", 100),
	prop(6, "Phobos", "red-frontier", 120),
	{ index: 7, name: "Wormhole Alpha", kind: "wormhole", warpTarget: 21 },
	prop(8, "Ceres", "asteroid-belt", 140),
	prop(9, "Vesta", "asteroid-belt", 160),
	galaxy(10, "Whirlpool", 220),
	{ index: 11, name: "Subspace Transmission", kind: "subspace", deck: "subspace" },
	prop(12, "Jupiter", "jovian-system", 180),
	prop(13, "Europa", "jovian-system", 200),
	{ index: 14, name: "Black Hole", kind: "blackhole" },
	prop(15, "Saturn", "ringed-sector", 220),
	prop(16, "Titan", "ringed-sector", 240),
	galaxy(17, "Sombrero", 240),
	{ index: 18, name: "Cosmic Anomaly", kind: "anomaly", deck: "anomaly" },
	prop(19, "Uranus", "ice-giants", 260),
	prop(20, "Neptune", "ice-giants", 280),
	{ index: 21, name: "Wormhole Beta", kind: "wormhole", warpTarget: 7 },
	prop(22, "Pluto", "kuiper-edge", 300),
	prop(23, "Eris", "kuiper-edge", 320),
	galaxy(24, "Triangulum", 260),
	{ index: 25, name: "Subspace Transmission", kind: "subspace", deck: "subspace" },
	prop(26, "Orbital Gateway", "home-orbit", 360),
	prop(27, "The Moon", "home-orbit", 400),
] as const;

export function spaceAt(index: number): Space {
	return BOARD[((index % 28) + 28) % 28] as Space;
}
