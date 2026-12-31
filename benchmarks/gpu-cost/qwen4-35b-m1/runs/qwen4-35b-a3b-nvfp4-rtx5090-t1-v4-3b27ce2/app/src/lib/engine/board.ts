/**
 * Space Monopoly — the 28-space clockwise ring (data-driven, geometry-agnostic).
 * Ring order and corner indices are game-rule invariants; rendered geometry
 * is a view-layer concern (docs/1-overview.md §2).
 */
import type { PropertySpace, SectorGroup, Space } from "./types";

export const BOARD_SIZE = 28;
export const EARTH_INDEX = 0;
export const WORMHOLE_ALPHA_INDEX = 7;
export const BLACKHOLE_INDEX = 14;
export const WORMHOLE_BETA_INDEX = 21;
/** Half the board: both portals warp forward this many spaces. */
export const WORMHOLE_WARP = 14;

/** Mission Grant credited when passing or landing on Earth (index 0). */
export const GO_CREDITS = 200;
/** Thruster fuel burned to escape the Black Hole. */
export const FUEL_COST = 50;
/** Consecutive failed escape rolls before fuel is auto-burned. */
export const BLACKHOLE_AUTO_PAY_TURNS = 3;

const RENT_TIERS: readonly [number, number, number, number, number, number] = [
	10, 20, 50, 70, 110, 150,
];

interface PropertySeed {
	name: string;
	group: SectorGroup;
	price: number;
	boardwalk?: boolean;
}

function property(index: number, seed: PropertySeed): PropertySpace {
	return {
		kind: "property",
		index,
		name: seed.name,
		corner: false,
		group: seed.group,
		price: seed.price,
		// M1 default rent curve: a flat ladder per the milestone spec; the
		// economy milestone may refine curves without touching call sites.
		rentTiers: RENT_TIERS,
		boardwalk: seed.boardwalk ?? false,
	};
}

const GALAXY_PRICE = 200;

/**
 * The canonical ring. Corners sit at 0/7/14/21; every side between corners
 * carries the symmetric 6-tile rhythm: property pair → galaxy → deck →
 * property pair (docs/1-overview.md §2).
 */
export const BOARD: readonly Space[] = [
	// — Sector 00: Earth (GO), bottom-right corner —
	{ kind: "earth", index: 0, name: "Earth", corner: true },
	property(1, { name: "Mercury", group: "inner-rock", price: 60 }),
	property(2, { name: "Venus", group: "inner-rock", price: 80 }),
	{ kind: "galaxy", index: 3, name: "Andromeda Gate", corner: false, price: GALAXY_PRICE },
	{ kind: "anomaly", index: 4, name: "Cosmic Anomaly", corner: false },
	property(5, { name: "Mars", group: "red-frontier", price: 100 }),
	property(6, { name: "Phobos", group: "red-frontier", price: 120 }),
	// — Sector 07: Wormhole Alpha, bottom-left corner —
	{
		kind: "wormhole",
		index: 7,
		name: "Wormhole Alpha",
		corner: true,
		warpTo: WORMHOLE_BETA_INDEX,
		warpGrantsEarth: false,
	},
	property(8, { name: "Ceres", group: "asteroid-belt", price: 140 }),
	property(9, { name: "Vesta", group: "asteroid-belt", price: 140 }),
	{ kind: "galaxy", index: 10, name: "Whirlpool Gate", corner: false, price: GALAXY_PRICE },
	{ kind: "subspace", index: 11, name: "Subspace Transmission", corner: false },
	property(12, { name: "Jupiter", group: "jovian-system", price: 160 }),
	property(13, { name: "Europa", group: "jovian-system", price: 160 }),
	// — Sector 14: Black Hole (Jail), top-left corner —
	{ kind: "blackhole", index: 14, name: "Black Hole", corner: true },
	property(15, { name: "Saturn", group: "ringed-sector", price: 180 }),
	property(16, { name: "Titan", group: "ringed-sector", price: 180 }),
	{ kind: "galaxy", index: 17, name: "Sombrero Gate", corner: false, price: GALAXY_PRICE },
	{ kind: "anomaly", index: 18, name: "Cosmic Anomaly", corner: false },
	property(19, { name: "Uranus", group: "ice-giants", price: 200 }),
	property(20, { name: "Neptune", group: "ice-giants", price: 200 }),
	// — Sector 21: Wormhole Beta, top-right corner —
	{
		kind: "wormhole",
		index: 21,
		name: "Wormhole Beta",
		corner: true,
		warpTo: WORMHOLE_ALPHA_INDEX,
		// The Beta → Alpha leg passes Earth: the Mission Grant is credited.
		warpGrantsEarth: true,
	},
	property(22, { name: "Pluto", group: "kuiper-edge", price: 220 }),
	property(23, { name: "Eris", group: "kuiper-edge", price: 220 }),
	{ kind: "galaxy", index: 24, name: "Triangulum Gate", corner: false, price: GALAXY_PRICE },
	{ kind: "subspace", index: 25, name: "Subspace Transmission", corner: false },
	property(26, { name: "Orbital Gateway", group: "home-orbit", price: 240 }),
	property(27, { name: "The Moon", group: "home-orbit", price: 280, boardwalk: true }),
] as const satisfies readonly Space[];

/** Look up a ring space by index (wraps defensively; ring order is fixed). */
export function spaceAt(index: number): Space {
	const space = BOARD[((index % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE];
	if (!space) throw new Error(`Unknown board index: ${index}`);
	return space;
}
