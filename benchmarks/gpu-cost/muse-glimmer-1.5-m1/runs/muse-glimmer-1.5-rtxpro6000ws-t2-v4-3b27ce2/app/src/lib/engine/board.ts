import type { Space } from "./types";

/** Rent ladders are documented M1 defaults (base / system bonus / 3 outposts / starbase). M2 owns the economy. */
function tiers(base: number): [number, number, number, number] {
	return [base, base * 2, base * 4, base * 8];
}

function property(
	index: number,
	name: string,
	colorGroup: string,
	price: number,
	rent: number,
): Space {
	return { index, kind: "property", name, colorGroup, price, rentTiers: tiers(rent) };
}

function galaxy(index: number, name: string, price: number, rent: number): Space {
	return { index, kind: "galaxy", name, price, rentTiers: tiers(rent) };
}

/**
 * The 28-space clockwise ring, indices 0–27. Rhythm along the ring:
 * corner, 2 properties, galaxy, card, 2 properties, corner, …
 * Corners: 0 Earth, 7 Wormhole Alpha, 14 Black Hole, 21 Wormhole Beta; 27 The Moon.
 */
export const SPACES: readonly Space[] = [
	{ index: 0, kind: "corner", name: "Earth", corner: "earth" },
	property(1, "Mercury", "inner-rock", 60, 6),
	property(2, "Venus", "inner-rock", 60, 6),
	galaxy(3, "Andromeda", 200, 25),
	{ index: 4, kind: "anomaly", name: "Cosmic Anomaly" },
	property(5, "Mars", "red-frontier", 100, 10),
	property(6, "Phobos", "red-frontier", 100, 10),
	{ index: 7, kind: "corner", name: "Wormhole Alpha", corner: "wormhole-alpha" },
	property(8, "Ceres", "asteroid-belt", 140, 14),
	property(9, "Vesta", "asteroid-belt", 140, 14),
	galaxy(10, "Whirlpool", 200, 25),
	{ index: 11, kind: "subspace", name: "Subspace Transmission" },
	property(12, "Jupiter", "jovian-system", 180, 18),
	property(13, "Europa", "jovian-system", 180, 18),
	{ index: 14, kind: "corner", name: "Black Hole", corner: "black-hole" },
	property(15, "Saturn", "ringed-sector", 220, 22),
	property(16, "Titan", "ringed-sector", 220, 22),
	galaxy(17, "Sombrero", 200, 25),
	{ index: 18, kind: "anomaly", name: "Cosmic Anomaly" },
	property(19, "Uranus", "ice-giants", 260, 26),
	property(20, "Neptune", "ice-giants", 260, 26),
	{ index: 21, kind: "corner", name: "Wormhole Beta", corner: "wormhole-beta" },
	property(22, "Pluto", "kuiper-edge", 300, 30),
	property(23, "Eris", "kuiper-edge", 300, 30),
	galaxy(24, "Triangulum", 200, 25),
	{ index: 25, kind: "subspace", name: "Subspace Transmission" },
	property(26, "Orbital Gateway", "home-orbit", 340, 34),
	property(27, "The Moon", "home-orbit", 400, 50),
];
