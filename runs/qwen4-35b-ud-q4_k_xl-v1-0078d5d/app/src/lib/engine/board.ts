/**
 * The 28-space Space Monopoly board: data-driven configuration and lookups.
 * Pure TypeScript — no Svelte or DOM imports allowed in `src/lib/engine/`.
 */

import {
	type BlackHoleSpace,
	BOARD_SIZE,
	type CardSpace,
	type CornerSpace,
	type EarthSpace,
	type GalaxySpace,
	type PropertySpace,
	type Space,
	type WormholeSpace,
} from "./types";

export const EARTH_INDEX = 0;
export const WORMHOLE_ALPHA_INDEX = 7;
export const BLACK_HOLE_INDEX = 14;
export const WORMHOLE_BETA_INDEX = 21;

/**
 * Maps a board index to its cell in the 8x8 perimeter grid.
 * Space 0 (Earth/GO) is bottom-right; play moves clockwise:
 * bottom row right→left, left column bottom→top, top row left→right,
 * right column top→bottom.
 */
export function perimeterCoord(index: number): { row: number; col: number } {
	if (index < 0 || index >= BOARD_SIZE) {
		throw new Error(`Board index ${index} out of range (0..${BOARD_SIZE - 1}).`);
	}
	if (index <= 7) return { row: 7, col: 7 - index };
	if (index <= 14) return { row: 14 - index, col: 0 };
	if (index <= 21) return { row: 0, col: index - 14 };
	return { row: index - 21, col: 7 };
}

/** Rent tiers derived from a property price: [base, 1 outpost, 2 outposts, starbase]. */
function rents(price: number): [number, number, number, number] {
	return [
		Math.max(2, Math.round(price / 10)),
		Math.round(price * 0.3),
		Math.round(price * 0.75),
		Math.round(price * 1.5),
	];
}

interface PropertySeed {
	name: string;
	group: PropertySpace["group"];
	price: number;
}

/** The 16 planets & moons as 8 symmetrical pairs, in board order around the loop. */
const PROPERTY_SEEDS: PropertySeed[] = [
	{ name: "Mercury", group: "inner-rock", price: 60 },
	{ name: "Venus", group: "inner-rock", price: 60 },
	{ name: "Mars", group: "red-frontier", price: 100 },
	{ name: "Phobos", group: "red-frontier", price: 100 },
	{ name: "Ceres", group: "asteroid-belt", price: 120 },
	{ name: "Vesta", group: "asteroid-belt", price: 120 },
	{ name: "Jupiter", group: "jovian", price: 160 },
	{ name: "Europa", group: "jovian", price: 160 },
	{ name: "Saturn", group: "ringed", price: 180 },
	{ name: "Titan", group: "ringed", price: 180 },
	{ name: "Uranus", group: "ice-giants", price: 200 },
	{ name: "Neptune", group: "ice-giants", price: 200 },
	{ name: "Pluto", group: "kuiper-edge", price: 220 },
	{ name: "Eris", group: "kuiper-edge", price: 220 },
	{ name: "Orbital Gateway", group: "home-orbit", price: 260 },
	{ name: "The Moon", group: "home-orbit", price: 300 },
];

/** Non-property spaces keyed by board index. */
const SPECIAL_SPACES: Record<number, Space> = {
	0: {
		index: 0,
		name: "Earth (GO)",
		kind: "earth",
		row: 0,
		col: 0,
		grant: 200,
	} satisfies EarthSpace,
	3: {
		index: 3,
		name: "Andromeda",
		kind: "galaxy",
		price: 200,
		baseRent: 25,
		row: 0,
		col: 0,
	} satisfies GalaxySpace,
	4: {
		index: 4,
		name: "Cosmic Anomaly",
		kind: "card",
		deck: "anomaly",
		row: 0,
		col: 0,
	} satisfies CardSpace,
	7: {
		index: 7,
		name: "Wormhole Alpha",
		kind: "wormhole",
		target: 21,
		row: 0,
		col: 0,
	} satisfies WormholeSpace,
	10: {
		index: 10,
		name: "Whirlpool",
		kind: "galaxy",
		price: 200,
		baseRent: 25,
		row: 0,
		col: 0,
	} satisfies GalaxySpace,
	11: {
		index: 11,
		name: "Subspace Transmission",
		kind: "card",
		deck: "transmission",
		row: 0,
		col: 0,
	} satisfies CardSpace,
	14: {
		index: 14,
		name: "Black Hole",
		kind: "blackhole",
		row: 0,
		col: 0,
	} satisfies BlackHoleSpace,
	17: {
		index: 17,
		name: "Sombrero",
		kind: "galaxy",
		price: 200,
		baseRent: 25,
		row: 0,
		col: 0,
	} satisfies GalaxySpace,
	18: {
		index: 18,
		name: "Cosmic Anomaly",
		kind: "card",
		deck: "anomaly",
		row: 0,
		col: 0,
	} satisfies CardSpace,
	21: {
		index: 21,
		name: "Wormhole Beta",
		kind: "wormhole",
		target: 7,
		row: 0,
		col: 0,
	} satisfies WormholeSpace,
	24: {
		index: 24,
		name: "Triangulum",
		kind: "galaxy",
		price: 200,
		baseRent: 25,
		row: 0,
		col: 0,
	} satisfies GalaxySpace,
	25: {
		index: 25,
		name: "Subspace Transmission",
		kind: "card",
		deck: "transmission",
		row: 0,
		col: 0,
	} satisfies CardSpace,
};

function buildBoard(): Space[] {
	const spaces: Space[] = [];
	let propertyCursor = 0;
	for (let index = 0; index < BOARD_SIZE; index++) {
		const { row, col } = perimeterCoord(index);
		const special = SPECIAL_SPACES[index];
		const space: Space = special
			? ({ ...special, row, col } as Space)
			: (() => {
					const seed = PROPERTY_SEEDS[propertyCursor++];
					return {
						index,
						name: seed.name,
						kind: "property" as const,
						group: seed.group,
						price: seed.price,
						rents: rents(seed.price),
						row,
						col,
					} satisfies PropertySpace;
				})();
		spaces.push(space);
	}
	return spaces;
}

/** The full 28-space board, indexed by board position. */
export const BOARD: readonly Space[] = buildBoard();

/** Fetch a space by board index (wraps modulo 28). */
export function getSpace(index: number): Space {
	return BOARD[((index % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE];
}

/** The four corner mechanic spaces (Earth, both wormholes, Black Hole). */
export function cornerSpace(index: number): CornerSpace {
	const space = getSpace(index);
	if (space.kind !== "earth" && space.kind !== "wormhole" && space.kind !== "blackhole") {
		throw new Error(`Space ${index} (${space.name}) is not a corner space.`);
	}
	return space;
}
