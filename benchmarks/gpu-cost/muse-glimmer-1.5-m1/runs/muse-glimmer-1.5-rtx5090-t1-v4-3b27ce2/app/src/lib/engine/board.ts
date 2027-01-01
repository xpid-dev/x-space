import type { PropertySpace, SectorGroup, Space } from "./types";

/** Rent schedule: [base, +1 outpost, +2, +3, starbase]. */
function rentTiers(price: number): readonly number[] {
	return [Math.round(price / 2), price, price * 2, price * 3, price * 5];
}

function prop(index: number, name: string, group: SectorGroup, price: number): PropertySpace {
	return { kind: "property", index, name, group, price, rentTiers: rentTiers(price) };
}

/**
 * The 28-space clockwise ring, index 0 = Earth (bottom-right).
 * Per side: corner → 2 properties → galaxy → card → 2 properties.
 * Cards: 4 anomaly, 11 subspace, 18 anomaly, 25 subspace.
 */
export const SPACES: readonly Space[] = [
	{ kind: "earth", index: 0, name: "Earth" },
	prop(1, "Mercury", "inner-rock", 60),
	prop(2, "Venus", "inner-rock", 60),
	{ kind: "galaxy", index: 3, name: "Andromeda", baseRent: 50 },
	{ kind: "card", index: 4, name: "Cosmic Anomaly", cardKind: "anomaly" },
	prop(5, "Mars", "red-frontier", 100),
	prop(6, "Phobos", "red-frontier", 100),
	{ kind: "wormhole-alpha", index: 7, name: "Wormhole Alpha" },
	prop(8, "Ceres", "asteroid-belt", 120),
	prop(9, "Vesta", "asteroid-belt", 120),
	{ kind: "galaxy", index: 10, name: "Whirlpool", baseRent: 60 },
	{ kind: "card", index: 11, name: "Subspace Transmission", cardKind: "subspace" },
	prop(12, "Jupiter", "jovian-system", 160),
	prop(13, "Europa", "jovian-system", 160),
	{ kind: "black-hole", index: 14, name: "Black Hole" },
	prop(15, "Saturn", "ringed-sector", 200),
	prop(16, "Titan", "ringed-sector", 200),
	{ kind: "galaxy", index: 17, name: "Sombrero", baseRent: 70 },
	{ kind: "card", index: 18, name: "Cosmic Anomaly", cardKind: "anomaly" },
	prop(19, "Uranus", "ice-giants", 240),
	prop(20, "Neptune", "ice-giants", 240),
	{ kind: "wormhole-beta", index: 21, name: "Wormhole Beta" },
	prop(22, "Pluto", "kuiper-edge", 280),
	prop(23, "Eris", "kuiper-edge", 280),
	{ kind: "galaxy", index: 24, name: "Triangulum", baseRent: 80 },
	{ kind: "card", index: 25, name: "Subspace Transmission", cardKind: "subspace" },
	prop(26, "Orbital Gateway", "home-orbit", 350),
	prop(27, "The Moon", "home-orbit", 400),
];

export function spaceAt(index: number): Space {
	const space = SPACES[((index % 28) + 28) % 28];
	if (!space) throw new RangeError(`No space at index ${index}`);
	return space;
}
