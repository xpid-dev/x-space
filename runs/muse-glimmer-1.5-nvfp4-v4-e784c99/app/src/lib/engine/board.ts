import type { RentTiers, SectorGroup, Space } from "./types";

export const EARTH_INDEX = 0;
export const WORMHOLE_ALPHA_INDEX = 7;
export const BLACK_HOLE_INDEX = 14;
export const WORMHOLE_BETA_INDEX = 21;
export const WORMHOLE_JUMP = 14;
export const MOON_INDEX = 27;

function rentTiers(price: number): RentTiers {
	const base = Math.round(price / 2);
	return {
		base,
		systemBonus: base * 2,
		outposts: [base * 2, base * 3, base * 4],
		starbase: base * 6,
	};
}

function prop(index: number, name: string, group: SectorGroup, price: number): Space {
	return { kind: "property", index, name, group, price, rentTiers: rentTiers(price) };
}

function galaxy(index: number, name: string, price: number): Space {
	return { kind: "galaxy", index, name, price, rentTiers: rentTiers(price) };
}

export const BOARD: readonly Space[] = [
	{ kind: "corner", index: 0, name: "Earth", corner: "earth" },
	prop(1, "Mercury", "inner-rock", 60),
	prop(2, "Venus", "inner-rock", 80),
	galaxy(3, "Andromeda", 200),
	{ kind: "card", index: 4, name: "Cosmic Anomaly", deck: "anomaly" },
	prop(5, "Mars", "red-frontier", 100),
	prop(6, "Phobos", "red-frontier", 120),
	{ kind: "corner", index: 7, name: "Wormhole Alpha", corner: "wormhole-alpha" },
	prop(8, "Ceres", "asteroid-belt", 140),
	prop(9, "Vesta", "asteroid-belt", 160),
	galaxy(10, "Whirlpool", 250),
	{ kind: "card", index: 11, name: "Subspace Transmission", deck: "subspace" },
	prop(12, "Jupiter", "jovian-system", 180),
	prop(13, "Europa", "jovian-system", 200),
	{ kind: "corner", index: 14, name: "Black Hole", corner: "black-hole" },
	prop(15, "Saturn", "ringed-sector", 220),
	prop(16, "Titan", "ringed-sector", 240),
	galaxy(17, "Sombrero", 300),
	{ kind: "card", index: 18, name: "Cosmic Anomaly", deck: "anomaly" },
	prop(19, "Uranus", "ice-giants", 260),
	prop(20, "Neptune", "ice-giants", 280),
	{ kind: "corner", index: 21, name: "Wormhole Beta", corner: "wormhole-beta" },
	prop(22, "Pluto", "kuiper-edge", 320),
	prop(23, "Eris", "kuiper-edge", 360),
	galaxy(24, "Triangulum", 350),
	{ kind: "card", index: 25, name: "Subspace Transmission", deck: "subspace" },
	prop(26, "Orbital Gateway", "home-orbit", 380),
	prop(27, "The Moon", "home-orbit", 400),
];

export function spaceAt(index: number): Space {
	const space = BOARD[index];
	if (!space) throw new RangeError(`Space index out of range: ${index}`);
	return space;
}
