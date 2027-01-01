import type { SectorId, Space } from "./types.js";

export const BOARD_SIZE = 28;
export const EARTH_INDEX = 0;
export const WORMHOLE_ALPHA = 7;
export const WORMHOLE_BETA = 21;
export const BLACK_HOLE_INDEX = 14;

function property(index: number, name: string, group: SectorId, price: number): Space {
	const base = Math.round(price * 0.12);
	return {
		index,
		name,
		kind: "property",
		group,
		price,
		rent: [base, base * 2, base * 4, base * 6],
	};
}

export const BOARD: readonly Space[] = [
	{ index: 0, name: "Earth", kind: "corner", corner: "earth" },
	property(1, "Mercury", "inner-rock", 60),
	property(2, "Venus", "inner-rock", 60),
	{ index: 3, name: "Andromeda", kind: "galaxy", price: 200 },
	{ index: 4, name: "Cosmic Anomaly", kind: "card", deck: "anomaly" },
	property(5, "Mars", "red-frontier", 100),
	property(6, "Phobos", "red-frontier", 100),
	{ index: 7, name: "Wormhole Alpha", kind: "corner", corner: "wormhole-alpha" },
	property(8, "Ceres", "asteroid-belt", 140),
	property(9, "Vesta", "asteroid-belt", 140),
	{ index: 10, name: "Whirlpool", kind: "galaxy", price: 200 },
	{ index: 11, name: "Subspace Transmission", kind: "card", deck: "subspace" },
	property(12, "Jupiter", "jovian-system", 180),
	property(13, "Europa", "jovian-system", 180),
	{ index: 14, name: "Black Hole", kind: "corner", corner: "black-hole" },
	property(15, "Saturn", "ringed-sector", 220),
	property(16, "Titan", "ringed-sector", 220),
	{ index: 17, name: "Sombrero", kind: "galaxy", price: 200 },
	{ index: 18, name: "Cosmic Anomaly", kind: "card", deck: "anomaly" },
	property(19, "Uranus", "ice-giants", 260),
	property(20, "Neptune", "ice-giants", 260),
	{ index: 21, name: "Wormhole Beta", kind: "corner", corner: "wormhole-beta" },
	property(22, "Pluto", "kuiper-edge", 300),
	property(23, "Eris", "kuiper-edge", 300),
	{ index: 24, name: "Triangulum", kind: "galaxy", price: 200 },
	{ index: 25, name: "Subspace Transmission", kind: "card", deck: "subspace" },
	property(26, "Orbital Gateway", "home-orbit", 350),
	property(27, "The Moon", "home-orbit", 400),
];

export function spaceAt(index: number): Space {
	if (index % 1 !== 0 || index < 0 || index >= BOARD_SIZE) {
		throw new RangeError(`space index out of range: ${index}`);
	}
	return BOARD[index] as Space;
}
