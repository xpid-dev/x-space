import type { PropertySpace, SectorId, Space } from "./types";

/**
 * The 28-space ring, clockwise from Earth (0). Invariants:
 * corners at 0 (Earth), 7 (Wormhole Alpha), 14 (Black Hole), 21 (Wormhole Beta);
 * 16 properties in 8 sector pairs, 4 galaxies, 2 anomaly + 2 subspace cards.
 * Each side follows: 2-property pair -> galaxy -> card -> 2-property pair.
 * Prices / rent tiers are M1 defaults (economy arrives in M2).
 */
function property(index: number, name: string, sector: SectorId, price: number): PropertySpace {
	const tiers = [
		Math.round(price * 0.1),
		Math.round(price * 0.3),
		Math.round(price * 0.6),
		price,
		Math.round(price * 1.5),
	];
	return { index, name, kind: "property", sector, price, rentTiers: tiers };
}

function galaxy(index: number, name: string, price: number): Space {
	return {
		index,
		name,
		kind: "galaxy",
		price,
		rentTiers: [50, 150, 250, 350, 500],
	};
}

export const BOARD: readonly Space[] = [
	// Bottom edge: Earth -> Wormhole Alpha
	{ index: 0, name: "Earth", kind: "corner", corner: "earth" },
	property(1, "Mercury", "inner-rock", 60),
	property(2, "Venus", "inner-rock", 60),
	galaxy(3, "Andromeda", 200),
	{ index: 4, name: "Cosmic Anomaly", kind: "card", deck: "anomaly" },
	property(5, "Mars", "red-frontier", 100),
	property(6, "Phobos", "red-frontier", 100),
	{ index: 7, name: "Wormhole Alpha", kind: "corner", corner: "wormhole-alpha" },
	// Left edge: -> Black Hole
	property(8, "Ceres", "asteroid-belt", 120),
	property(9, "Vesta", "asteroid-belt", 120),
	galaxy(10, "Whirlpool", 220),
	{ index: 11, name: "Subspace Transmission", kind: "card", deck: "subspace" },
	property(12, "Jupiter", "jovian-system", 140),
	property(13, "Europa", "jovian-system", 140),
	{ index: 14, name: "Black Hole", kind: "corner", corner: "black-hole" },
	// Top edge: -> Wormhole Beta
	property(15, "Saturn", "ringed-sector", 160),
	property(16, "Titan", "ringed-sector", 160),
	galaxy(17, "Sombrero", 240),
	{ index: 18, name: "Cosmic Anomaly", kind: "card", deck: "anomaly" },
	property(19, "Uranus", "ice-giants", 180),
	property(20, "Neptune", "ice-giants", 180),
	{ index: 21, name: "Wormhole Beta", kind: "corner", corner: "wormhole-beta" },
	// Right edge: -> back to Earth (27 is a Home Orbit property, not a corner)
	property(22, "Pluto", "kuiper-edge", 200),
	property(23, "Eris", "kuiper-edge", 200),
	galaxy(24, "Triangulum", 260),
	{ index: 25, name: "Subspace Transmission", kind: "card", deck: "subspace" },
	property(26, "Orbital Gateway", "home-orbit", 220),
	property(27, "The Moon", "home-orbit", 240),
];
