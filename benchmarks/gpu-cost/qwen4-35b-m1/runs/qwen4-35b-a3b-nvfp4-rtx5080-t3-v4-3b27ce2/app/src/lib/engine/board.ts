/**
 * Space Monopoly — the data-driven 28-space orbital ring.
 *
 * Ring order and corner indices are game-rule invariants (`docs/1-overview.md` §2).
 * Rendered geometry is NOT encoded here — the view layer maps ring indices to
 * adaptive grid coordinates (`src/lib/components/board/geometry.ts`).
 */
import type { ColorGroupId, CornerSpace, Space } from "./types";

export const BOARD_SIZE = 28;

/** Canonical corner indices (invariants of the rule set). */
export const CORNER_INDICES: readonly number[] = [0, 7, 14, 21];

export const EARTH_INDEX = 0;
export const WORMHOLE_ALPHA_INDEX = 7;
export const BLACK_HOLE_INDEX = 14;
export const WORMHOLE_BETA_INDEX = 21;

/** Mission Grant credited for passing or landing on Earth. */
export const EARTH_GRANT = 200;
/** Starting credit reserve for every commander. Documented M1 default. */
export const STARTING_CREDITS = 1500;
/** Thruster fuel cost paid to escape the Black Hole. */
export const FUEL_COST = 50;
/** On the 3rd consecutive trapped turn the ship auto-pays fuel if affordable. */
export const AUTO_PAY_TURN = 3;
/** Wormholes warp exactly half the ring forward; warp never chains. */
export const WORMHOLE_JUMP = 14;

/**
 * Canonical rent schedule for a property price (M2 economy consumes these).
 * `[base, system-bonus, outpost-1, outpost-2, outpost-3, starbase]`.
 */
export function rentTiersFor(price: number): readonly number[] {
	const base = Math.max(2, Math.round(price / 10));
	return [base, base * 2, base * 3, base * 5, base * 7, base * 10];
}

interface ColorGroupMeta {
	id: ColorGroupId;
	label: string;
}

export const COLOR_GROUPS: readonly ColorGroupMeta[] = [
	{ id: "inner-rock", label: "Inner Rock" },
	{ id: "red-frontier", label: "Red Frontier" },
	{ id: "asteroid-belt", label: "Asteroid Belt" },
	{ id: "jovian-system", label: "Jovian System" },
	{ id: "ringed-sector", label: "Ringed Sector" },
	{ id: "ice-giants", label: "Ice Giants" },
	{ id: "kuiper-edge", label: "Kuiper Edge" },
	{ id: "home-orbit", label: "Home Orbit" },
];

/**
 * The 28-space ring, clockwise from Earth. Each side follows the symmetric
 * 6-tile rhythm: 2-property pair → Galaxy → Card → 2-property pair.
 */
export const BOARD: readonly Space[] = [
	// ── Corner 00: Earth (GO) ─────────────────────────────────────────────
	{ kind: "earth", index: 0, name: "Earth" },
	// ── Side 1 (01–06): Inner Rock → Galaxy → Anomaly → Red Frontier ─────
	{
		kind: "property",
		index: 1,
		name: "Mercury",
		price: 60,
		rentTiers: rentTiersFor(60),
		colorGroup: "inner-rock",
		pairIndex: 0,
	},
	{
		kind: "property",
		index: 2,
		name: "Venus",
		price: 60,
		rentTiers: rentTiersFor(60),
		colorGroup: "inner-rock",
		pairIndex: 1,
	},
	{ kind: "galaxy", index: 3, name: "Andromeda" },
	{ kind: "anomaly", index: 4, name: "Cosmic Anomaly" },
	{
		kind: "property",
		index: 5,
		name: "Mars",
		price: 100,
		rentTiers: rentTiersFor(100),
		colorGroup: "red-frontier",
		pairIndex: 0,
	},
	{
		kind: "property",
		index: 6,
		name: "Phobos",
		price: 100,
		rentTiers: rentTiersFor(100),
		colorGroup: "red-frontier",
		pairIndex: 1,
	},
	// ── Corner 07: Wormhole Alpha ─────────────────────────────────────────
	{ kind: "wormhole", index: 7, name: "Wormhole Alpha", target: 21 },
	// ── Side 2 (08–13): Asteroid Belt → Galaxy → Subspace → Jovian ───────
	{
		kind: "property",
		index: 8,
		name: "Ceres",
		price: 120,
		rentTiers: rentTiersFor(120),
		colorGroup: "asteroid-belt",
		pairIndex: 0,
	},
	{
		kind: "property",
		index: 9,
		name: "Vesta",
		price: 120,
		rentTiers: rentTiersFor(120),
		colorGroup: "asteroid-belt",
		pairIndex: 1,
	},
	{ kind: "galaxy", index: 10, name: "Whirlpool" },
	{ kind: "subspace", index: 11, name: "Subspace Transmission" },
	{
		kind: "property",
		index: 12,
		name: "Jupiter",
		price: 140,
		rentTiers: rentTiersFor(140),
		colorGroup: "jovian-system",
		pairIndex: 0,
	},
	{
		kind: "property",
		index: 13,
		name: "Europa",
		price: 140,
		rentTiers: rentTiersFor(140),
		colorGroup: "jovian-system",
		pairIndex: 1,
	},
	// ── Corner 14: Black Hole (Event Horizon) ─────────────────────────────
	{ kind: "blackhole", index: 14, name: "Black Hole" },
	// ── Side 3 (15–20): Ringed Sector → Galaxy → Anomaly → Ice Giants ─────
	{
		kind: "property",
		index: 15,
		name: "Saturn",
		price: 160,
		rentTiers: rentTiersFor(160),
		colorGroup: "ringed-sector",
		pairIndex: 0,
	},
	{
		kind: "property",
		index: 16,
		name: "Titan",
		price: 160,
		rentTiers: rentTiersFor(160),
		colorGroup: "ringed-sector",
		pairIndex: 1,
	},
	{ kind: "galaxy", index: 17, name: "Sombrero" },
	{ kind: "anomaly", index: 18, name: "Cosmic Anomaly" },
	{
		kind: "property",
		index: 19,
		name: "Uranus",
		price: 180,
		rentTiers: rentTiersFor(180),
		colorGroup: "ice-giants",
		pairIndex: 0,
	},
	{
		kind: "property",
		index: 20,
		name: "Neptune",
		price: 180,
		rentTiers: rentTiersFor(180),
		colorGroup: "ice-giants",
		pairIndex: 1,
	},
	// ── Corner 21: Wormhole Beta ──────────────────────────────────────────
	{ kind: "wormhole", index: 21, name: "Wormhole Beta", target: 7 },
	// ── Side 4 (22–27): Kuiper Edge → Galaxy → Subspace → Home Orbit ──────
	{
		kind: "property",
		index: 22,
		name: "Pluto",
		price: 220,
		rentTiers: rentTiersFor(220),
		colorGroup: "kuiper-edge",
		pairIndex: 0,
	},
	{
		kind: "property",
		index: 23,
		name: "Eris",
		price: 220,
		rentTiers: rentTiersFor(220),
		colorGroup: "kuiper-edge",
		pairIndex: 1,
	},
	{ kind: "galaxy", index: 24, name: "Triangulum" },
	{ kind: "subspace", index: 25, name: "Subspace Transmission" },
	{
		kind: "property",
		index: 26,
		name: "Orbital Gateway",
		price: 260,
		rentTiers: rentTiersFor(260),
		colorGroup: "home-orbit",
		pairIndex: 0,
	},
	{
		kind: "property",
		index: 27,
		name: "The Moon",
		price: 300,
		rentTiers: rentTiersFor(300),
		colorGroup: "home-orbit",
		pairIndex: 1,
	},
];

export function spaceAt(index: number): Space {
	const space = BOARD[((index % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE];
	if (!space) throw new Error(`Board index out of range: ${index}`);
	return space;
}

export function isCorner(index: number): boolean {
	return CORNER_INDICES.includes(((index % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE);
}

export function asCornerSpace(space: Space): CornerSpace | null {
	return space.kind === "earth" || space.kind === "wormhole" || space.kind === "blackhole"
		? space
		: null;
}
