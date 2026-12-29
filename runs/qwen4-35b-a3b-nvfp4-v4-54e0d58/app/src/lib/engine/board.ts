import type {
	CardSpace,
	CornerSpace,
	GalaxySpace,
	PropertyColorGroup,
	PropertySpace,
	Space,
} from "./types";
import { BOARD_SIZE } from "./types";

/**
 * The 28-space clockwise ring. Geometry-agnostic: no grid coordinates live here —
 * rendered placement is a view-layer concern (see docs/1-overview.md §2).
 *
 * Ring invariants: corners sit at 0 (Earth/GO), 7 (Wormhole Alpha), 14 (Black Hole)
 * and 21 (Wormhole Beta). Every side between corners follows the symmetric
 * 6-tile rhythm: 2-property pair → Galaxy → Card → 2-property pair.
 *
 * Note: index 27 (The Moon) is the "Boardwalk" of the Home Orbit pair, not a corner —
 * the corner set is exactly {0, 7, 14, 21} per docs/1-overview.md §2.
 */

/**
 * M2 rent curve, derived from base price (canonical source — economy.ts reads these).
 * Five tiers, one per build state: [base, 1 outpost, 2 outposts, 3 outposts, starbase].
 */
function rentTiers(price: number): readonly [number, number, number, number, number] {
	const base = Math.max(5, Math.round(price * 0.1));
	return [base, base * 3, base * 6, base * 8, base * 10];
}

function property(
	index: number,
	name: string,
	colorGroup: PropertyColorGroup,
	price: number,
): PropertySpace {
	return { index, name, kind: "property", colorGroup, price, rentTiers: rentTiers(price) };
}

function galaxy(index: number, name: string, price: number): GalaxySpace {
	return { index, name, kind: "galaxy", price };
}

function card(index: number, name: string, deck: CardSpace["deck"]): CardSpace {
	return { index, name, kind: "card", deck };
}

function corner(index: number, name: string, mechanic: CornerSpace["mechanic"]): CornerSpace {
	return { index, name, kind: "corner", mechanic };
}

export const BOARD: readonly Space[] = [
	// Side 0 — bottom edge (Earth → Wormhole Alpha)
	corner(0, "Earth", "earth"),
	property(1, "Mercury", "inner-rock", 60),
	property(2, "Venus", "inner-rock", 100),
	galaxy(3, "Andromeda", 200),
	card(4, "Cosmic Anomaly", "anomaly"),
	property(5, "Mars", "red-frontier", 140),
	property(6, "Phobos", "red-frontier", 160),
	// Side 1 — left edge (Wormhole Alpha → Black Hole)
	corner(7, "Wormhole Alpha", "wormhole-alpha"),
	property(8, "Ceres", "asteroid-belt", 180),
	property(9, "Vesta", "asteroid-belt", 200),
	galaxy(10, "Whirlpool", 220),
	card(11, "Subspace Transmission", "transmission"),
	property(12, "Jupiter", "jovian-system", 240),
	property(13, "Europa", "jovian-system", 260),
	// Side 2 — top edge (Black Hole → Wormhole Beta)
	corner(14, "Black Hole", "black-hole"),
	property(15, "Saturn", "ringed-sector", 300),
	property(16, "Titan", "ringed-sector", 320),
	galaxy(17, "Sombrero", 240),
	card(18, "Cosmic Anomaly", "anomaly"),
	property(19, "Uranus", "ice-giants", 360),
	property(20, "Neptune", "ice-giants", 400),
	// Side 3 — right edge (Wormhole Beta → Earth)
	corner(21, "Wormhole Beta", "wormhole-beta"),
	property(22, "Pluto", "kuiper-edge", 440),
	property(23, "Eris", "kuiper-edge", 480),
	galaxy(24, "Triangulum", 260),
	card(25, "Subspace Transmission", "transmission"),
	property(26, "Orbital Gateway", "home-orbit", 520),
	property(27, "The Moon", "home-orbit", 600),
];

/** The canonical space lookup used by every consumer (board data is the source). */
export function spaceAt(index: number): Space {
	return BOARD[((index % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE];
}
