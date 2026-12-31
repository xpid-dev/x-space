/**
 * The data-driven 28-space board.
 *
 * Canonical clockwise ring: corners at indices 0 / 7 / 14 / 21, exactly six
 * non-corner spaces per side following the overview's rhythm
 * (2 properties → Galaxy → Card → 2 properties). Geometry-agnostic: this file
 * never mentions rows, columns, or pixel layout — the view layer maps ring
 * indices onto an adaptive perimeter (see `src/lib/components/board/geometry.ts`).
 */
import type { CardSpace, CornerSpace, GalaxySpace, PropertySpace, SectorId, Space } from "./types";

export const BOARD_SIZE = 28;

export const EARTH_INDEX = 0;
export const WORMHOLE_ALPHA_INDEX = 7;
export const BLACK_HOLE_INDEX = 14;
export const WORMHOLE_BETA_INDEX = 21;
export const MOON_INDEX = 27;

/** Canonical corner ring indices (rules invariant). */
export const CORNER_INDICES: readonly number[] = [0, 7, 14, 21];

function property(
	index: number,
	name: string,
	sector: SectorId,
	price: number,
	rent: [base: number, outposts: [number, number, number], starbase: number],
): PropertySpace {
	const [base, outposts, starbase] = rent;
	return {
		kind: "property",
		index,
		name,
		sector,
		price,
		rent: { base, systemBonus: base * 2, outposts, starbase },
	};
}

function galaxy(index: number, name: string): GalaxySpace {
	return { kind: "galaxy", index, name };
}

function card(index: number, name: string, deck: CardSpace["deck"]): CardSpace {
	return { kind: "card", index, name, deck };
}

function corner(index: number, name: string, cornerKind: CornerSpace["cornerKind"]): CornerSpace {
	return { kind: "corner", index, name, cornerKind };
}

/**
 * Full 28-space ring. Prices/rent tiers are documented Milestone 1 defaults
 * (two-way-door decision per ENGINEERING §1); M2 owns purchase/economy rules.
 * Side rhythm per `docs/1-overview.md` §2: pair → Galaxy → Card → pair.
 */
export const BOARD: readonly Space[] = [
	// Side 1 — bottom edge (Earth → Wormhole Alpha)
	corner(0, "Earth", "earth"),
	property(1, "Mercury", "inner-rock", 100, [10, [30, 90, 160], 250]),
	property(2, "Venus", "inner-rock", 120, [12, [40, 100, 180], 280]),
	galaxy(3, "Andromeda"),
	card(4, "Cosmic Anomaly", "anomaly"),
	property(5, "Mars", "red-frontier", 140, [14, [50, 110, 200], 300]),
	property(6, "Phobos", "red-frontier", 160, [16, [60, 130, 220], 340]),
	// Side 2 — left edge (Wormhole Alpha → Black Hole)
	corner(7, "Wormhole Alpha", "wormhole"),
	property(8, "Ceres", "asteroid-belt", 180, [18, [70, 150, 250], 380]),
	property(9, "Vesta", "asteroid-belt", 180, [18, [70, 150, 250], 380]),
	galaxy(10, "Whirlpool"),
	card(11, "Subspace Beacon", "subspace"),
	property(12, "Jupiter", "jovian-system", 220, [22, [90, 180, 300], 450]),
	property(13, "Europa", "jovian-system", 240, [24, [100, 200, 340], 500]),
	// Side 3 — top edge (Black Hole → Wormhole Beta)
	corner(14, "Black Hole", "blackhole"),
	property(15, "Saturn", "ringed-sector", 260, [26, [110, 220, 380], 550]),
	property(16, "Titan", "ringed-sector", 260, [26, [110, 220, 380], 550]),
	galaxy(17, "Sombrero"),
	card(18, "Cosmic Anomaly", "anomaly"),
	property(19, "Uranus", "ice-giants", 300, [30, [130, 260, 440], 620]),
	property(20, "Neptune", "ice-giants", 300, [30, [130, 260, 440], 620]),
	// Side 4 — right edge (Wormhole Beta → back to Earth)
	corner(21, "Wormhole Beta", "wormhole"),
	property(22, "Pluto", "kuiper-edge", 320, [32, [150, 300, 500], 700]),
	property(23, "Eris", "kuiper-edge", 340, [34, [160, 320, 540], 750]),
	galaxy(24, "Triangulum"),
	card(25, "Subspace Beacon", "subspace"),
	property(26, "Orbital Gateway", "home-orbit", 360, [36, [180, 360, 600], 800]),
	property(27, "The Moon", "home-orbit", 400, [40, [200, 400, 700], 900]),
];

if (BOARD.length !== BOARD_SIZE) {
	throw new Error(`Board data corrupted: expected ${BOARD_SIZE} spaces, got ${BOARD.length}`);
}

/** Fetch a space by canonical ring index (wraps negatives, rejects non-integers). */
export function getSpace(index: number): Space {
	const normalized = ((index % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
	const space = BOARD[normalized];
	if (!space) {
		throw new Error(`Board data corrupted: no space at index ${normalized}`);
	}
	return space;
}
