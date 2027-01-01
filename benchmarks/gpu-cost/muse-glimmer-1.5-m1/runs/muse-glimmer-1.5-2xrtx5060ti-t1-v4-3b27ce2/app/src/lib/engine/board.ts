import type { PropertySpace, Space } from "./types";

function prop(
	index: number,
	name: string,
	sectorId: PropertySpace["sectorId"],
	pairId: string,
	price: number,
	rentTiers: PropertySpace["rentTiers"],
): PropertySpace {
	return { kind: "property", index, name, emblem: "planet", sectorId, pairId, price, rentTiers };
}

/**
 * The 28-space clockwise ring. Ring order is engine truth; rendered grid
 * coordinates are a view-layer concern (see Board geometry in the UI layer).
 * Each side follows a 6-tile rhythm: pair → Galaxy → Card → pair.
 */
export const BOARD: readonly Space[] = [
	{ kind: "corner", index: 0, name: "Earth", emblem: "earth", corner: "earth" },
	prop(1, "Mercury", "inner-rock", "inner-rock", 300, [100, 200, 400, 600, 1000]),
	prop(2, "Venus", "inner-rock", "inner-rock", 320, [110, 220, 430, 650, 1100]),
	{ kind: "galaxy", index: 3, name: "Andromeda", emblem: "galaxy", price: 2000 },
	{ kind: "card", index: 4, name: "Subspace Transmission", emblem: "dish", deck: "subspace" },
	prop(5, "Mars", "red-frontier", "red-frontier", 340, [120, 240, 460, 700, 1200]),
	prop(6, "Phobos", "red-frontier", "red-frontier", 360, [130, 260, 500, 760, 1300]),
	{
		kind: "corner",
		index: 7,
		name: "Wormhole Alpha",
		emblem: "wormhole",
		corner: "wormhole-alpha",
	},
	prop(8, "Ceres", "asteroid-belt", "asteroid-belt", 380, [140, 280, 540, 820, 1400]),
	prop(9, "Vesta", "asteroid-belt", "asteroid-belt", 400, [150, 300, 580, 880, 1500]),
	{ kind: "galaxy", index: 10, name: "Whirlpool", emblem: "galaxy", price: 2000 },
	{ kind: "card", index: 11, name: "Cosmic Anomaly", emblem: "flare", deck: "anomaly" },
	prop(12, "Jupiter", "jovian-system", "jovian-system", 420, [160, 320, 620, 940, 1600]),
	prop(13, "Europa", "jovian-system", "jovian-system", 440, [170, 340, 660, 1000, 1700]),
	{ kind: "corner", index: 14, name: "Black Hole", emblem: "blackhole", corner: "black-hole" },
	prop(15, "Saturn", "ringed-sector", "ringed-sector", 460, [180, 360, 700, 1060, 1800]),
	prop(16, "Titan", "ringed-sector", "ringed-sector", 480, [190, 380, 740, 1120, 1900]),
	{ kind: "galaxy", index: 17, name: "Sombrero", emblem: "galaxy", price: 2000 },
	{ kind: "card", index: 18, name: "Subspace Transmission", emblem: "dish", deck: "subspace" },
	prop(19, "Uranus", "ice-giants", "ice-giants", 500, [200, 400, 780, 1180, 2000]),
	prop(20, "Neptune", "ice-giants", "ice-giants", 520, [210, 420, 820, 1240, 2100]),
	{ kind: "corner", index: 21, name: "Wormhole Beta", emblem: "wormhole", corner: "wormhole-beta" },
	prop(22, "Pluto", "kuiper-edge", "kuiper-edge", 540, [220, 440, 860, 1300, 2200]),
	prop(23, "Eris", "kuiper-edge", "kuiper-edge", 560, [230, 460, 900, 1360, 2300]),
	{ kind: "galaxy", index: 24, name: "Triangulum", emblem: "galaxy", price: 2000 },
	{ kind: "card", index: 25, name: "Cosmic Anomaly", emblem: "flare", deck: "anomaly" },
	prop(26, "Orbital Gateway", "home-orbit", "home-orbit", 580, [240, 480, 940, 1420, 2400]),
	prop(27, "The Moon", "home-orbit", "home-orbit", 600, [250, 500, 980, 1500, 2500]),
];

/** Look up a space by ring index. Throws RangeError for out-of-range indices. */
export function getSpace(index: number): Space {
	if (!Number.isInteger(index) || index < 0 || index >= BOARD.length) {
		throw new RangeError(`Space index out of range: ${index}`);
	}
	const space: Space | undefined = BOARD[index];
	if (space === undefined) {
		throw new RangeError(`Space index out of range: ${index}`);
	}
	return space;
}
