import type { Space } from "./types";

/** Canonical clockwise ring size — invariant of the game rules. */
export const BOARD_SIZE = 28;

/** Corner indices (invariant). */
export const CORNER_EARTH = 0;
export const CORNER_WORMHOLE_ALPHA = 7;
export const CORNER_BLACK_HOLE = 14;
export const CORNER_WORMHOLE_BETA = 21;

/** Wormholes warp forward exactly half the board. */
export const WORMHOLE_WARP = BOARD_SIZE / 2;

/**
 * The 28-space board, data-driven and geometry-agnostic.
 * Ring order and corner indices are rules invariants; rendered layout is
 * a view-layer concern (adaptive perimeter — see docs/1-overview.md §2).
 *
 * Each side follows the 6-tile rhythm: 2-property pair → Galaxy → Card → 2-property pair.
 */
export const BOARD: readonly Space[] = [
	// --- Side 1: Earth (0) → Wormhole Alpha (7) ---
	{ index: 0, kind: "earth", name: "Earth" },
	{ index: 1, kind: "property", name: "Mercury", sector: "inner-rock", price: 60, rent: 6 },
	{ index: 2, kind: "property", name: "Venus", sector: "inner-rock", price: 60, rent: 6 },
	{ index: 3, kind: "galaxy", name: "Andromeda" },
	{ index: 4, kind: "anomaly", name: "Cosmic Anomaly" },
	{ index: 5, kind: "property", name: "Mars", sector: "red-frontier", price: 100, rent: 10 },
	{ index: 6, kind: "property", name: "Phobos", sector: "red-frontier", price: 100, rent: 10 },
	// --- Corner 7 ---
	{ index: 7, kind: "wormhole", name: "Wormhole Alpha" },
	// --- Side 2: Wormhole Alpha (7) → Black Hole (14) ---
	{ index: 8, kind: "property", name: "Ceres", sector: "asteroid-belt", price: 120, rent: 12 },
	{ index: 9, kind: "property", name: "Vesta", sector: "asteroid-belt", price: 120, rent: 12 },
	{ index: 10, kind: "galaxy", name: "Whirlpool" },
	{ index: 11, kind: "anomaly", name: "Cosmic Anomaly" },
	{ index: 12, kind: "property", name: "Jupiter", sector: "jovian-system", price: 140, rent: 14 },
	{ index: 13, kind: "property", name: "Europa", sector: "jovian-system", price: 140, rent: 14 },
	// --- Corner 14 ---
	{ index: 14, kind: "blackhole", name: "Black Hole" },
	// --- Side 3: Black Hole (14) → Wormhole Beta (21) ---
	{ index: 15, kind: "property", name: "Saturn", sector: "ringed-sector", price: 160, rent: 16 },
	{ index: 16, kind: "property", name: "Titan", sector: "ringed-sector", price: 160, rent: 16 },
	{ index: 17, kind: "galaxy", name: "Sombrero" },
	{ index: 18, kind: "subspace", name: "Subspace Transmission" },
	{ index: 19, kind: "property", name: "Pluto", sector: "kuiper-edge", price: 200, rent: 20 },
	{ index: 20, kind: "property", name: "Eris", sector: "kuiper-edge", price: 200, rent: 20 },
	// --- Corner 21 ---
	{ index: 21, kind: "wormhole", name: "Wormhole Beta" },
	// --- Side 4: Wormhole Beta (21) → Earth (0) ---
	{ index: 22, kind: "property", name: "Uranus", sector: "ice-giants", price: 180, rent: 18 },
	{ index: 23, kind: "property", name: "Neptune", sector: "ice-giants", price: 180, rent: 18 },
	{ index: 24, kind: "galaxy", name: "Triangulum" },
	{ index: 25, kind: "subspace", name: "Subspace Transmission" },
	{
		index: 26,
		kind: "property",
		name: "Orbital Gateway",
		sector: "home-orbit",
		price: 220,
		rent: 22,
	},
	{ index: 27, kind: "property", name: "The Moon", sector: "home-orbit", price: 240, rent: 24 },
] as const satisfies readonly Space[];

/** Look up a space by ring index (0–27). */
export function spaceAt(index: number): Space {
	const space = BOARD[((index % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE];
	if (!space) throw new Error(`spaceAt: index ${index} out of range`);
	return space;
}
