import type { PropertySpace, Space } from "./types.js";

export const BOARD_SIZE = 28;

function property(index: number, name: string, group: string, price: number): PropertySpace {
	const base = price;
	return {
		kind: "property",
		index,
		name,
		group,
		price,
		rentTiers: [base, base * 2, base * 3, base * 4, base * 6],
	};
}

/** Sector group -> CSS custom property for the tile ribbon. */
export const SECTOR_COLOR_VARS: Record<string, string> = {
	"inner-rock": "var(--sector-inner-rock)",
	"red-frontier": "var(--sector-red-frontier)",
	"asteroid-belt": "var(--sector-asteroid-belt)",
	"jovian-system": "var(--sector-jovian-system)",
	"ringed-sector": "var(--sector-ringed-sector)",
	"ice-giants": "var(--sector-ice-giants)",
	"kuiper-edge": "var(--sector-kuiper-edge)",
	"home-orbit": "var(--sector-home-orbit)",
};

/**
 * The 28-space clockwise ring. Corners at 0 / 7 / 14 / 21.
 * Each side: 2 property -> galaxy -> card -> 2 property.
 * Prices and rent tiers are documented two-way-door defaults.
 */
export const BOARD: readonly Space[] = [
	{ kind: "corner", index: 0, name: "Earth", corner: "earth" },
	property(1, "Mercury", "inner-rock", 60),
	property(2, "Venus", "inner-rock", 80),
	{ kind: "galaxy", index: 3, name: "Andromeda", group: "andromeda" },
	{ kind: "anomaly", index: 4, name: "Cosmic Anomaly", deck: "anomaly" },
	property(5, "Ceres", "asteroid-belt", 140),
	property(6, "Vesta", "asteroid-belt", 160),
	{ kind: "corner", index: 7, name: "Wormhole Alpha", corner: "wormhole-alpha" },
	property(8, "Mars", "red-frontier", 100),
	property(9, "Phobos", "red-frontier", 120),
	{ kind: "galaxy", index: 10, name: "Whirlpool", group: "whirlpool" },
	{ kind: "subspace", index: 11, name: "Subspace Transmission", deck: "subspace" },
	property(12, "Jupiter", "jovian-system", 180),
	property(13, "Europa", "jovian-system", 200),
	{ kind: "corner", index: 14, name: "Black Hole", corner: "black-hole" },
	property(15, "Saturn", "ringed-sector", 220),
	property(16, "Titan", "ringed-sector", 240),
	{ kind: "galaxy", index: 17, name: "Sombrero", group: "sombrero" },
	{ kind: "anomaly", index: 18, name: "Cosmic Anomaly", deck: "anomaly" },
	property(19, "Uranus", "ice-giants", 260),
	property(20, "Neptune", "ice-giants", 280),
	{ kind: "corner", index: 21, name: "Wormhole Beta", corner: "wormhole-beta" },
	property(22, "Pluto", "kuiper-edge", 300),
	property(23, "Eris", "kuiper-edge", 320),
	{ kind: "galaxy", index: 24, name: "Triangulum", group: "triangulum" },
	{ kind: "subspace", index: 25, name: "Subspace Transmission", deck: "subspace" },
	property(26, "Orbital Gateway", "home-orbit", 340),
	property(27, "The Moon", "home-orbit", 360),
];

export function spaceAt(index: number): Space {
	const space = BOARD[index];
	if (!space) throw new RangeError(`Board index out of range: ${index}`);
	return space;
}
