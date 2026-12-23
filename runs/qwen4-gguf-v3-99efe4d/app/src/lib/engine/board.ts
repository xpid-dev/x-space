/**
 * The data-driven 28-space board: names, color groups, prices, rent tiers.
 *
 * Ring order is an invariant of the rules: 28 spaces, clockwise, corners at
 * 0 / 7 / 14 / 21. Each side between corners follows the rhythm
 * "2-property pair → galaxy → card → 2-property pair", giving 16 properties
 * (8 symmetrical pairs), 4 galaxies, and 4 card spaces (2 per deck).
 *
 * Geometry-agnostic: no grid coordinates live here. Rendered positions are a
 * view-layer concern (see src/lib/components/board/layout.ts).
 */
import type { ColorGroupId, PropertySpace, Space } from "./types";

export const BOARD_SIZE = 28;

/** Canonical corner ring indices (Earth, Wormhole Alpha, Black Hole, Wormhole Beta). */
export const CORNER_INDICES: readonly number[] = [0, 7, 14, 21];

/**
 * Corner identity is derived from ring position, never from SpaceKind —
 * Wormhole and BlackHole spaces are corners too, but carry functional kinds.
 */
export function isCorner(index: number): boolean {
	return index % 7 === 0;
}

function planet(
	index: number,
	name: string,
	colorGroup: ColorGroupId,
	price: number,
	baseRent: number,
): PropertySpace {
	return {
		index,
		name,
		kind: "property",
		colorGroup,
		price,
		rentTiers: [baseRent, baseRent * 4, baseRent * 10, baseRent * 20],
	};
}

/** The full board, index-ordered 0–27. Frozen: the engine never mutates it.
 *
 * Soft hyphens (U+00AD) mark deliberate break points in long names so
 * phone-width tiles wrap as "Trans-mission" instead of splitting words
 * arbitrarily; they are invisible when no break occurs. */
const SH = "\u00AD";

export const BOARD: readonly Space[] = Object.freeze([
	// Bottom side: Earth (GO) → Inner Rock → Andromeda → Cosmic Anomaly → Red Frontier
	{ index: 0, name: "Earth", kind: "earth" },
	planet(1, "Mercury", "innerRock", 60, 6),
	planet(2, "Venus", "innerRock", 100, 10),
	{ index: 3, name: `Andro${SH}meda`, kind: "galaxy" },
	{ index: 4, name: "Cosmic Anomaly", kind: "card", deck: "cosmicAnomaly" },
	planet(5, "Mars", "redFrontier", 140, 14),
	planet(6, "Phobos", "redFrontier", 180, 18),
	// Left side: Wormhole Alpha → Asteroid Belt → Whirlpool → Subspace → Jovian
	{ index: 7, name: `Worm${SH}hole Alpha`, kind: "wormhole" },
	planet(8, "Ceres", "asteroidBelt", 220, 22),
	planet(9, "Vesta", "asteroidBelt", 260, 26),
	{ index: 10, name: `Whirl${SH}pool`, kind: "galaxy" },
	{
		index: 11,
		name: `Sub${SH}space Trans${SH}mission`,
		kind: "card",
		deck: "subspaceTransmission",
	},
	planet(12, "Jupiter", "jovian", 300, 30),
	planet(13, "Europa", "jovian", 340, 34),
	// Top side: Black Hole → Ringed Sector → Sombrero → Cosmic Anomaly → Ice Giants
	{ index: 14, name: "Black Hole", kind: "blackhole" },
	planet(15, "Saturn", "ringed", 380, 38),
	planet(16, "Titan", "ringed", 420, 42),
	{ index: 17, name: `Som${SH}brero`, kind: "galaxy" },
	{ index: 18, name: "Cosmic Anomaly", kind: "card", deck: "cosmicAnomaly" },
	planet(19, "Uranus", "iceGiants", 460, 46),
	planet(20, "Neptune", "iceGiants", 500, 50),
	// Right side: Wormhole Beta → Kuiper Edge → Triangulum → Subspace → Home Orbit
	{ index: 21, name: `Worm${SH}hole Beta`, kind: "wormhole" },
	planet(22, "Pluto", "kuiperEdge", 540, 54),
	planet(23, "Eris", "kuiperEdge", 580, 58),
	{ index: 24, name: `Tri${SH}angulum`, kind: "galaxy" },
	{
		index: 25,
		name: `Sub${SH}space Trans${SH}mission`,
		kind: "card",
		deck: "subspaceTransmission",
	},
	planet(26, "Orbital Gateway", "homeOrbit", 620, 62),
	planet(27, "The Moon", "homeOrbit", 700, 70),
]);

/** Color-group display order (used by the view layer for legends/palettes). */
export const COLOR_GROUP_ORDER: readonly ColorGroupId[] = [
	"innerRock",
	"redFrontier",
	"asteroidBelt",
	"jovian",
	"ringed",
	"iceGiants",
	"kuiperEdge",
	"homeOrbit",
];

/** Safe accessor for a ring index (throws on out-of-range — engine invariant). */
export function spaceAt(index: number): Space {
	const space = BOARD[index];
	if (!space) {
		throw new Error(`Space index out of range: ${index}`);
	}
	return space;
}
