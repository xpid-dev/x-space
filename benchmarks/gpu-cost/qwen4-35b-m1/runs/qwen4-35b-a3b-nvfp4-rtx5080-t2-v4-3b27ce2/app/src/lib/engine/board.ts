/**
 * Space Monopoly — the 28-space clockwise ring (docs/1-overview.md §2).
 * Ring indices 0–27 with corners at 0/7/14/21 are invariants of the rules;
 * rendered grid geometry is a view-layer concern (engine stays geometry-free).
 *
 * Per-side rhythm (symmetrical): 2-property pair → Galaxy → Card → pair.
 * Prices/rents are two-way-door defaults picked for M1; the M2 economy owns
 * tuning. FUEL_COST is the single source of truth for Black Hole escape fuel.
 */
import type { Space } from "./types";

/** Thruster fuel burned to escape the Event Horizon (also the M1 auto-pay cost). */
export const FUEL_COST = 100;

/** Consecutive trapped turns before the auto-pay safety net fires. */
export const MAX_BLACKHOLE_TURNS = 3;

/** Earth (GO) mission grant credited when passing or landing on Space 0. */
export const EARTH_GRANT = 200;

/** Starting credits for every commander (two-way-door default for M1). */
export const START_CREDITS = 1500;

export const BOARD: readonly Space[] = [
	{ kind: "corner", index: 0, name: "Earth", corner: "earth", note: "Mission Grant +200 CR" },
	{
		kind: "property",
		index: 1,
		name: "Mercury",
		sector: "inner-rock",
		price: 60,
		rents: [3, 15, 45, 90],
	},
	{
		kind: "property",
		index: 2,
		name: "Venus",
		sector: "inner-rock",
		price: 60,
		rents: [4, 20, 60, 100],
	},
	{ kind: "galaxy", index: 3, name: "Andromeda", galaxy: "andromeda", price: 200, rent: 20 },
	{ kind: "card", index: 4, name: "Cosmic Anomaly", deck: "anomaly" },
	{
		kind: "property",
		index: 5,
		name: "Mars",
		sector: "red-frontier",
		price: 100,
		rents: [6, 30, 90, 150],
	},
	{
		kind: "property",
		index: 6,
		name: "Phobos",
		sector: "red-frontier",
		price: 100,
		rents: [6, 30, 90, 150],
	},
	{
		kind: "corner",
		index: 7,
		name: "Wormhole Alpha",
		corner: "wormhole-alpha",
		note: "Warp +14 → Sector 21",
	},
	{
		kind: "property",
		index: 8,
		name: "Ceres",
		sector: "asteroid-belt",
		price: 120,
		rents: [8, 40, 100, 170],
	},
	{
		kind: "property",
		index: 9,
		name: "Vesta",
		sector: "asteroid-belt",
		price: 140,
		rents: [10, 50, 120, 190],
	},
	{ kind: "galaxy", index: 10, name: "Whirlpool", galaxy: "whirlpool", price: 200, rent: 20 },
	{ kind: "card", index: 11, name: "Cosmic Anomaly", deck: "anomaly" },
	{
		kind: "property",
		index: 12,
		name: "Jupiter",
		sector: "jovian-system",
		price: 180,
		rents: [12, 60, 140, 220],
	},
	{
		kind: "property",
		index: 13,
		name: "Europa",
		sector: "jovian-system",
		price: 180,
		rents: [12, 60, 140, 220],
	},
	{
		kind: "corner",
		index: 14,
		name: "Black Hole",
		corner: "black-hole",
		note: "Event Horizon — trapped",
	},
	{
		kind: "property",
		index: 15,
		name: "Saturn",
		sector: "ringed-sector",
		price: 200,
		rents: [14, 70, 160, 250],
	},
	{
		kind: "property",
		index: 16,
		name: "Titan",
		sector: "ringed-sector",
		price: 220,
		rents: [16, 80, 180, 270],
	},
	{ kind: "galaxy", index: 17, name: "Sombrero", galaxy: "sombrero", price: 200, rent: 20 },
	{ kind: "card", index: 18, name: "Subspace Transmission", deck: "transmission" },
	{
		kind: "property",
		index: 19,
		name: "Uranus",
		sector: "ice-giants",
		price: 240,
		rents: [18, 90, 190, 290],
	},
	{
		kind: "property",
		index: 20,
		name: "Neptune",
		sector: "ice-giants",
		price: 240,
		rents: [18, 90, 190, 290],
	},
	{
		kind: "corner",
		index: 21,
		name: "Wormhole Beta",
		corner: "wormhole-beta",
		note: "Warp +14 → Sector 7",
	},
	{
		kind: "property",
		index: 22,
		name: "Pluto",
		sector: "kuiper-edge",
		price: 260,
		rents: [20, 100, 210, 310],
	},
	{
		kind: "property",
		index: 23,
		name: "Eris",
		sector: "kuiper-edge",
		price: 280,
		rents: [22, 110, 230, 330],
	},
	{ kind: "galaxy", index: 24, name: "Triangulum", galaxy: "triangulum", price: 200, rent: 20 },
	{ kind: "card", index: 25, name: "Subspace Transmission", deck: "transmission" },
	{
		kind: "property",
		index: 26,
		name: "Orbital Gateway",
		sector: "home-orbit",
		price: 300,
		rents: [24, 120, 240, 350],
	},
	{
		kind: "property",
		index: 27,
		name: "The Moon",
		sector: "home-orbit",
		price: 350,
		rents: [28, 140, 280, 420],
	},
];

if (BOARD.length !== 28) {
	throw new Error(`Board must have exactly 28 spaces, got ${BOARD.length}`);
}

/** Look up a space by ring index (wraps negatives/oversized safely). */
export function spaceAt(index: number): Space {
	const space = BOARD[wrapIndex(index)];
	if (!space) throw new Error(`Unknown ring index ${index}`);
	return space;
}

/** Normalize any integer to a ring index in 0–27. */
export function wrapIndex(index: number): number {
	return ((index % 28) + 28) % 28;
}
