/**
 * The 28-space clockwise ring — data-driven board configuration.
 *
 * Ring order and corner indices are rule invariants; rendered geometry is a
 * view-layer concern (docs/1-overview.md §2). Corners: 0 Earth (GO), 7
 * Wormhole Alpha, 14 Black Hole (Jail), 21 Wormhole Beta. The Moon (27) is
 * the Home Orbit "boardwalk" prime real estate.
 *
 * Documented M1 defaults (two-way-door decisions, docs/ENGINEERING.md §1):
 * - STARTING_CREDITS = 1500 (no spending exists in M1; M2 economy inherits).
 * - Earth mission grant = +200 CR on pass or landing.
 * - Black Hole fuel = 50 CR; auto-pay forced on the 3rd trapped turn.
 * - rentTiers are placeholder curves ([base, x4, x10, x20] shape); the
 *   economy milestone consumes them.
 */
import type { EmblemId, SectorId, Space } from "./types";

export const BOARD_SIZE = 28;
export const EARTH_INDEX = 0;
export const WORMHOLE_ALPHA_INDEX = 7;
export const BLACKHOLE_INDEX = 14;
export const WORMHOLE_BETA_INDEX = 21;

export const EARTH_GRANT = 200;
export const STARTING_CREDITS = 1500;
export const BLACKHOLE_FUEL_COST = 50;
export const BLACKHOLE_AUTO_PAY_TURNS = 3;

/** Placeholder rent curve from base price: [base, x4, x10, x20], rounded to 5 CR. */
function rentTiers(price: number): readonly number[] {
	const round5 = (n: number): number => Math.round(n / 5) * 5;
	return [round5(price * 0.1), round5(price * 0.4), round5(price * 1.0), round5(price * 2.0)];
}

const GALAXY_RENT = [25, 100, 250, 500];
const NO_RENT = [0, 0, 0, 0];

interface SpaceSeed {
	kind: Space["kind"];
	name: string;
	sector: SectorId | null;
	price: number;
	rent?: readonly number[];
	emblem: EmblemId;
}

/**
 * Ring seeds in clockwise order. Each side follows the symmetric
 * 6-tile rhythm: 2-property pair -> Galaxy -> Card -> 2-property pair.
 */
const SEEDS: readonly SpaceSeed[] = [
	{ kind: "earth", name: "Earth", sector: null, price: 0, rent: NO_RENT, emblem: "earth" },
	{ kind: "property", name: "Mercury", sector: "inner-rock", price: 60, emblem: "rocky-orb" },
	{ kind: "property", name: "Venus", sector: "inner-rock", price: 60, emblem: "rocky-orb" },
	{
		kind: "galaxy",
		name: "Andromeda",
		sector: null,
		price: 200,
		rent: GALAXY_RENT,
		emblem: "galaxy",
	},
	{
		kind: "anomaly",
		name: "Cosmic Anomaly",
		sector: null,
		price: 0,
		rent: NO_RENT,
		emblem: "anomaly",
	},
	{ kind: "property", name: "Mars", sector: "red-frontier", price: 100, emblem: "red-orb" },
	{ kind: "property", name: "Phobos", sector: "red-frontier", price: 100, emblem: "rocky-orb" },
	{
		kind: "wormhole",
		name: "Wormhole Alpha",
		sector: null,
		price: 0,
		rent: NO_RENT,
		emblem: "wormhole",
	},
	{ kind: "property", name: "Ceres", sector: "asteroid-belt", price: 120, emblem: "belt-orb" },
	{ kind: "property", name: "Vesta", sector: "asteroid-belt", price: 140, emblem: "belt-orb" },
	{
		kind: "galaxy",
		name: "Whirlpool",
		sector: null,
		price: 200,
		rent: GALAXY_RENT,
		emblem: "galaxy",
	},
	{
		kind: "subspace",
		name: "Subspace Transmission",
		sector: null,
		price: 0,
		rent: NO_RENT,
		emblem: "subspace",
	},
	{ kind: "property", name: "Jupiter", sector: "jovian-system", price: 180, emblem: "gas-giant" },
	{ kind: "property", name: "Europa", sector: "jovian-system", price: 180, emblem: "gas-giant" },
	{
		kind: "blackhole",
		name: "Black Hole",
		sector: null,
		price: 0,
		rent: NO_RENT,
		emblem: "blackhole",
	},
	{ kind: "property", name: "Saturn", sector: "ringed-sector", price: 220, emblem: "ringed-orb" },
	{ kind: "property", name: "Titan", sector: "ringed-sector", price: 240, emblem: "ringed-orb" },
	{
		kind: "galaxy",
		name: "Sombrero",
		sector: null,
		price: 200,
		rent: GALAXY_RENT,
		emblem: "galaxy",
	},
	{
		kind: "anomaly",
		name: "Cosmic Anomaly",
		sector: null,
		price: 0,
		rent: NO_RENT,
		emblem: "anomaly",
	},
	{ kind: "property", name: "Uranus", sector: "ice-giants", price: 280, emblem: "ice-orb" },
	{ kind: "property", name: "Neptune", sector: "ice-giants", price: 300, emblem: "ice-orb" },
	{
		kind: "wormhole",
		name: "Wormhole Beta",
		sector: null,
		price: 0,
		rent: NO_RENT,
		emblem: "wormhole",
	},
	{ kind: "property", name: "Pluto", sector: "kuiper-edge", price: 340, emblem: "kuiper-orb" },
	{ kind: "property", name: "Eris", sector: "kuiper-edge", price: 360, emblem: "kuiper-orb" },
	{
		kind: "galaxy",
		name: "Triangulum",
		sector: null,
		price: 200,
		rent: GALAXY_RENT,
		emblem: "galaxy",
	},
	{
		kind: "subspace",
		name: "Subspace Transmission",
		sector: null,
		price: 0,
		rent: NO_RENT,
		emblem: "subspace",
	},
	{
		kind: "property",
		name: "Orbital Gateway",
		sector: "home-orbit",
		price: 400,
		emblem: "gateway",
	},
	{ kind: "property", name: "The Moon", sector: "home-orbit", price: 450, emblem: "crescent" },
];

if (SEEDS.length !== BOARD_SIZE) {
	throw new Error(`Board configuration must define exactly ${BOARD_SIZE} spaces`);
}

/** The canonical 28-space clockwise ring. Index i is SEEDS[i]. */
export const BOARD: readonly Space[] = SEEDS.map((seed, index) => ({
	index,
	kind: seed.kind,
	name: seed.name,
	sector: seed.sector,
	price: seed.price,
	rentTiers: seed.rent ?? rentTiers(seed.price),
	emblem: seed.emblem,
}));

/** Bounds-checked space lookup (satisfies noUncheckedIndexedAccess without casts). */
export function spaceAt(index: number): Space {
	const space = BOARD[index];
	if (space === undefined || index < 0 || index >= BOARD_SIZE) {
		throw new RangeError(`Space index out of ring bounds: ${index}`);
	}
	return space;
}
