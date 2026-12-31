/**
 * The 28-space data-driven board: canonical clockwise ring (indices 0–27).
 *
 * Ring invariants (pinned by unit tests so later milestones cannot drift them):
 * - Corners at 0 (Earth/GO), 7 (Wormhole Alpha), 14 (Black Hole), 21 (Wormhole Beta).
 * - Each side between corners follows the 6-tile rhythm:
 *   2-property pair → Galaxy → Card → 2-property pair (overview §2).
 * - Galaxies at 3/10/17/24 (Andromeda, Whirlpool, Sombrero, Triangulum).
 * - Card spaces at 4/11/18/25, alternating decks: Cosmic Anomaly (4, 18),
 *   Subspace Transmission (11, 25) — 2 + 2 total (overview §2).
 * - Rendered grid coordinates are a view-layer concern; the engine is
 *   geometry-agnostic (no 8×8 assumption).
 */
import type { CardSpace, CornerSpace, GalaxySpace, PropertySpace, SectorId, Space } from "./types";

export const BOARD_LENGTH = 28;
export const EARTH = 0;
export const WORMHOLE_ALPHA = 7;
export const BLACK_HOLE = 14;
export const WORMHOLE_BETA = 21;
/** Wormholes warp forward 14 spaces (half the board) in the direction of play. */
export const WARP_STEPS = BOARD_LENGTH / 2;

export const CORNER_INDICES: readonly number[] = [EARTH, WORMHOLE_ALPHA, BLACK_HOLE, WORMHOLE_BETA];

const earth: CornerSpace = { index: EARTH, kind: "earth", name: "Earth (GO)" };
const wormholeAlpha: CornerSpace = {
	index: WORMHOLE_ALPHA,
	kind: "wormhole",
	name: "Wormhole Alpha",
};
const blackHole: CornerSpace = { index: BLACK_HOLE, kind: "blackhole", name: "Black Hole" };
const wormholeBeta: CornerSpace = { index: WORMHOLE_BETA, kind: "wormhole", name: "Wormhole Beta" };

/** [base, outpost1, outpost2, outpost3, starbase] — documented default rent curve. */
function property(
	index: number,
	name: string,
	sector: SectorId,
	price: number,
	rent: readonly [number, number, number, number, number],
): PropertySpace {
	return { index, kind: "property", name, sector, price, rentTiers: rent };
}

function galaxy(index: number, name: string): GalaxySpace {
	return { index, kind: "galaxy", name, price: 200, rentTiers: [25, 50, 100, 200] };
}

function card(index: number, deck: CardSpace["deck"]): CardSpace {
	return {
		index,
		kind: "card",
		name: deck === "cosmic-anomaly" ? "Cosmic Anomaly" : "Subspace Transmission",
		deck,
	};
}

/**
 * Clockwise ring 0–27. Sides (corner + 6 tiles):
 *   0–6  Inner Rock → Galaxy → Card → Red Frontier
 *   7–13 Asteroid Belt → Galaxy → Card → Jovian System
 *   14–20 Ringed Sector → Galaxy → Card → Ice Giants
 *   21–27 Kuiper Edge → Galaxy → Card → Home Orbit (Orbital Gateway + The Moon)
 */
export const BOARD: readonly Space[] = [
	earth,
	property(1, "Mercury", "inner-rock", 60, [6, 30, 90, 270, 400]),
	property(2, "Venus", "inner-rock", 60, [6, 30, 90, 270, 400]),
	galaxy(3, "Andromeda"),
	card(4, "cosmic-anomaly"),
	property(5, "Mars", "red-frontier", 100, [10, 50, 150, 450, 625]),
	property(6, "Phobos", "red-frontier", 100, [10, 50, 150, 450, 625]),
	wormholeAlpha,
	property(8, "Ceres", "asteroid-belt", 140, [14, 70, 200, 550, 750]),
	property(9, "Vesta", "asteroid-belt", 140, [14, 70, 200, 550, 750]),
	galaxy(10, "Whirlpool"),
	card(11, "subspace-transmission"),
	property(12, "Jupiter", "jovian-system", 180, [18, 90, 250, 700, 900]),
	property(13, "Europa", "jovian-system", 180, [18, 90, 250, 700, 900]),
	blackHole,
	property(15, "Saturn", "ringed-sector", 220, [22, 110, 330, 800, 1000]),
	property(16, "Titan", "ringed-sector", 220, [22, 110, 330, 800, 1000]),
	galaxy(17, "Sombrero"),
	card(18, "cosmic-anomaly"),
	property(19, "Uranus", "ice-giants", 260, [26, 130, 390, 900, 1100]),
	property(20, "Neptune", "ice-giants", 260, [26, 130, 390, 900, 1100]),
	wormholeBeta,
	property(22, "Pluto", "kuiper-edge", 300, [30, 150, 450, 1000, 1200]),
	property(23, "Eris", "kuiper-edge", 300, [30, 150, 450, 1000, 1200]),
	galaxy(24, "Triangulum"),
	card(25, "subspace-transmission"),
	property(26, "Orbital Gateway", "home-orbit", 350, [35, 175, 500, 1100, 1400]),
	property(27, "The Moon", "home-orbit", 400, [50, 200, 600, 1400, 1750]),
];

if (BOARD.length !== BOARD_LENGTH) {
	throw new Error(`Board must have exactly ${BOARD_LENGTH} spaces, got ${BOARD.length}`);
}

/** Clockwise advance from `from` by `steps` (mod 28). */
export function advance(from: number, steps: number): number {
	return (((from + steps) % BOARD_LENGTH) + BOARD_LENGTH) % BOARD_LENGTH;
}

export function spaceAt(index: number): Space {
	const space = BOARD[index];
	if (!space) {
		throw new Error(`No space at index ${index}`);
	}
	return space;
}
