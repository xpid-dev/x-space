/**
 * The canonical 28-space clockwise ring (docs/1-overview.md §2).
 * Geometry is a view-layer concern: this file records ring order only.
 */
import type { Space } from "./types";

export const BOARD_SIZE = 28;
export const EARTH_INDEX = 0;
export const WORMHOLE_ALPHA_INDEX = 7;
export const WORMHOLE_BETA_INDEX = 21;
export const BLACK_HOLE_INDEX = 14;
export const WORMHOLE_PAIR: Record<number, number> = {
	[WORMHOLE_ALPHA_INDEX]: WORMHOLE_BETA_INDEX,
	[WORMHOLE_BETA_INDEX]: WORMHOLE_ALPHA_INDEX,
};

function property(
	index: number,
	name: string,
	groupId: string,
	groupName: string,
	price: number,
	rentTiers: readonly [number, number, number, number, number],
): Space {
	return {
		index,
		name,
		kind: "property",
		groupId,
		groupName,
		price,
		baseRent: rentTiers[0],
		rentTiers,
	};
}

function galaxy(
	index: number,
	name: string,
	price: number,
	rentTiers: readonly [number, number, number, number, number],
): Space {
	return { index, name, kind: "galaxy", price, baseRent: rentTiers[0], rentTiers };
}

export const BOARD: readonly Space[] = [
	{ index: 0, name: "Earth", kind: "corner", cornerKind: "earth" },
	property(1, "Mercury", "inner-rock", "Inner Rock", 60, [6, 12, 30, 90, 160]),
	property(2, "Venus", "inner-rock", "Inner Rock", 60, [6, 12, 30, 90, 160]),
	galaxy(3, "Andromeda", 200, [50, 150, 250, 400, 550]),
	{ index: 4, name: "Cosmic Anomaly", kind: "card", cardKind: "anomaly" },
	property(5, "Mars", "red-frontier", "Red Frontier", 100, [10, 20, 50, 150, 250]),
	property(6, "Phobos", "red-frontier", "Red Frontier", 100, [10, 20, 50, 150, 250]),
	{ index: 7, name: "Wormhole Alpha", kind: "corner", cornerKind: "wormhole-alpha" },
	property(8, "Ceres", "asteroid-belt", "Asteroid Belt", 140, [14, 28, 70, 190, 320]),
	property(9, "Vesta", "asteroid-belt", "Asteroid Belt", 140, [14, 28, 70, 190, 320]),
	galaxy(10, "Whirlpool", 200, [50, 150, 250, 400, 550]),
	{ index: 11, name: "Subspace Transmission", kind: "card", cardKind: "subspace" },
	property(12, "Jupiter", "jovian-system", "Jovian System", 180, [18, 36, 90, 250, 420]),
	property(13, "Europa", "jovian-system", "Jovian System", 180, [18, 36, 90, 250, 420]),
	{ index: 14, name: "Black Hole", kind: "corner", cornerKind: "black-hole" },
	property(15, "Saturn", "ringed-sector", "Ringed Sector", 220, [22, 44, 110, 300, 500]),
	property(16, "Titan", "ringed-sector", "Ringed Sector", 220, [22, 44, 110, 300, 500]),
	galaxy(17, "Sombrero", 200, [50, 150, 250, 400, 550]),
	{ index: 18, name: "Cosmic Anomaly", kind: "card", cardKind: "anomaly" },
	property(19, "Uranus", "ice-giants", "Ice Giants", 260, [26, 52, 130, 350, 550]),
	property(20, "Neptune", "ice-giants", "Ice Giants", 260, [26, 52, 130, 350, 550]),
	{ index: 21, name: "Wormhole Beta", kind: "corner", cornerKind: "wormhole-beta" },
	property(22, "Pluto", "kuiper-edge", "Kuiper Edge", 300, [30, 60, 150, 400, 600]),
	property(23, "Eris", "kuiper-edge", "Kuiper Edge", 300, [30, 60, 150, 400, 600]),
	galaxy(24, "Triangulum", 200, [50, 150, 250, 400, 550]),
	{ index: 25, name: "Subspace Transmission", kind: "card", cardKind: "subspace" },
	property(26, "Orbital Gateway", "home-orbit", "Home Orbit", 350, [35, 70, 175, 450, 700]),
	property(27, "The Moon", "home-orbit", "Home Orbit", 400, [50, 100, 200, 600, 900]),
];

const spaceByIndexRecord: Record<number, Space> = {};
for (const space of BOARD) spaceByIndexRecord[space.index] = space;
export const SPACE_BY_INDEX: Readonly<Record<number, Space>> = spaceByIndexRecord;

export function spaceByIndex(index: number): Space {
	const space = SPACE_BY_INDEX[index];
	if (!space) throw new RangeError(`Unknown space index: ${index}`);
	return space;
}
