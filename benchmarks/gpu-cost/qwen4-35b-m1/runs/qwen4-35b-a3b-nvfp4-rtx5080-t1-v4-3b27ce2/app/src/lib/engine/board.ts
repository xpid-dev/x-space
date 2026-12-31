/**
 * Space Monopoly — the 28-space data-driven board + rule constants.
 *
 * Ring order and corner indices (0/7/14/21) are engine invariants; rendered
 * grid geometry is a view-layer concern (see components/board/geometry.ts).
 */

import type { CardDeckId, CornerId, SectorId, Space } from "./types";

export const SPACE_COUNT = 28;

export const EARTH_INDEX = 0;
export const WORMHOLE_ALPHA_INDEX = 7;
export const BLACK_HOLE_INDEX = 14;
export const WORMHOLE_BETA_INDEX = 21;
export const THE_MOON_INDEX = 27;

/** Starting credit reserve per commander (DESIGN-BRIEF §7 readouts show `1,500 CR`). */
export const STARTING_CREDITS_CR = 1500;
/** Earth Mission Grant credited when passing or landing on Space 0. */
export const EARTH_GRANT_CR = 200;
/** Thruster fuel burn to escape the Black Hole manually. */
export const FUEL_COST_CR = 50;
/** Wormholes warp the ship forward 14 spaces (half the board) in the direction of play. */
export const WORMHOLE_WARP_SPACES = 14;
/**
 * Trapped turns completed before the emergency protocol auto-burns fuel.
 * The auto-pay fires on the third trapped turn, i.e. when `blackHoleTurns`
 * equals this value at roll time.
 */
export const BLACK_HOLE_AUTO_PAY_TURNS = 2;

/** Default Milestone 1 fleet configuration (Milestone 3 adds custom names/livery). */
export const DEFAULT_FLEET: readonly { readonly name: string; readonly livery: string }[] = [
	{ name: "VANGUARD-1", livery: "#4be1ff" },
	{ name: "CASSINI-2", livery: "#4fe3a5" },
	{ name: "HELIOS-3", livery: "#ffb84d" },
	{ name: "AEGIS-4", livery: "#8f7bff" },
];

/** Placeholder rent tiers for Milestone 1; the real economy curve lands in Milestone 2. */
function rentTiers(price: number): readonly [number, number, number, number] {
	return [Math.round(price * 0.1), Math.round(price * 0.3), Math.round(price * 0.75), price];
}

function property(index: number, name: string, sector: SectorId, price: number): Space {
	return { index, kind: "property", name, sector, price, rentTiers: rentTiers(price) };
}

function galaxy(index: number, name: string): Space {
	return { index, kind: "galaxy", name };
}

function cardSpace(
	index: number,
	name: string,
	deck: CardDeckId,
	kind: "anomaly-card" | "subspace-card",
): Space {
	return { index, kind, name, deck };
}

function corner(index: number, name: string, cornerId: CornerId): Space {
	return { index, kind: "corner", name, cornerId };
}

/**
 * The canonical clockwise ring. Each side follows the 6-tile rhythm
 * pair → galaxy → card → pair (docs/1-overview.md §2).
 */
export const BOARD: readonly Space[] = [
	// — Side 1: Earth → Wormhole Alpha —
	corner(0, "Earth", "earth"),
	property(1, "Mercury", "inner-rock", 60),
	property(2, "Venus", "inner-rock", 100),
	galaxy(3, "Andromeda"),
	cardSpace(4, "Solar Flare Watch", "cosmic-anomaly", "anomaly-card"),
	property(5, "Mars", "red-frontier", 140),
	property(6, "Phobos", "red-frontier", 180),
	corner(7, "Wormhole Alpha", "wormhole-alpha"),
	// — Side 2: Wormhole Alpha → Black Hole —
	property(8, "Ceres", "asteroid-belt", 220),
	property(9, "Vesta", "asteroid-belt", 260),
	galaxy(10, "Whirlpool"),
	cardSpace(11, "Deep Space Relay", "subspace-transmission", "subspace-card"),
	property(12, "Jupiter", "jovian-system", 300),
	property(13, "Europa", "jovian-system", 340),
	corner(14, "Black Hole", "black-hole"),
	// — Side 3: Black Hole → Wormhole Beta —
	property(15, "Saturn", "ringed-sector", 380),
	property(16, "Titan", "ringed-sector", 420),
	galaxy(17, "Sombrero"),
	cardSpace(18, "Asteroid Field Report", "cosmic-anomaly", "anomaly-card"),
	property(19, "Uranus", "ice-giants", 460),
	property(20, "Neptune", "ice-giants", 500),
	corner(21, "Wormhole Beta", "wormhole-beta"),
	// — Side 4: Wormhole Beta → Earth —
	property(22, "Pluto", "kuiper-edge", 540),
	property(23, "Eris", "kuiper-edge", 580),
	galaxy(24, "Triangulum"),
	cardSpace(25, "Science Dividend", "subspace-transmission", "subspace-card"),
	property(26, "Orbital Gateway", "home-orbit", 620),
	property(27, "The Moon", "home-orbit", 800),
];

if (BOARD.length !== SPACE_COUNT) {
	throw new Error(`board must contain exactly ${SPACE_COUNT} spaces`);
}
