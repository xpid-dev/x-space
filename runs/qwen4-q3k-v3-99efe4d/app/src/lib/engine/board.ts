import {
	BLACK_HOLE_INDEX,
	BOARD_SIZE,
	type ColorGroup,
	EARTH_INDEX,
	type Space,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
} from "./types";

/**
 * The 28-space board as data. Ring order is the canonical invariant: indices
 * increase clockwise, corners sit at 0 / 7 / 14 / 21, and every side between
 * corners follows the same 6-tile rhythm: property pair → galaxy → card →
 * property pair. Rendered geometry is a view-layer concern (see
 * `src/lib/components/board/layout.ts`) — nothing here knows about grids.
 */

type PropertySeed = readonly [name: string, price: number, base: number];

const property = (group: ColorGroup, [name, price, base]: PropertySeed): Space => ({
	kind: "property",
	name,
	colorGroup: group,
	price,
	// Rent tiers: bare, 1 Outpost, 2 Outposts, 3 Outposts, Starbase.
	rent: [base, base * 5, base * 15, base * 25, base * 40],
});

/**
 * Builds the ring. Each side contributes six tiles between its two corners:
 *   bottom  1–6   (Earth → Wormhole Alpha)
 *   left    8–13  (Wormhole Alpha → Black Hole)
 *   top     15–20 (Black Hole → Wormhole Beta)
 *   right   22–27 (Wormhole Beta → Earth, The Moon at 27)
 */
function buildBoard(): readonly Space[] {
	const board: Space[] = new Array<Space>(BOARD_SIZE);

	board[EARTH_INDEX] = { kind: "corner", corner: "earth", name: "Earth (GO)" };
	board[WORMHOLE_ALPHA_INDEX] = {
		kind: "corner",
		corner: "wormhole-alpha",
		name: "Wormhole Alpha",
	};
	board[BLACK_HOLE_INDEX] = { kind: "corner", corner: "black-hole", name: "Black Hole" };
	board[WORMHOLE_BETA_INDEX] = { kind: "corner", corner: "wormhole-beta", name: "Wormhole Beta" };

	// Bottom side: Inner Rock pair, Andromeda galaxy, Cosmic Anomaly, Red Frontier pair.
	board[1] = property("inner-rock", ["Mercury", 60, 4]);
	board[2] = property("inner-rock", ["Venus", 80, 6]);
	board[3] = { kind: "galaxy", name: "Andromeda", price: 200, baseRent: 25 };
	board[4] = { kind: "card", name: "Cosmic Anomaly", deck: "anomaly" };
	board[5] = property("red-frontier", ["Mars", 100, 8]);
	board[6] = property("red-frontier", ["Phobos", 120, 10]);

	// Left side: Asteroid Belt pair, Whirlpool galaxy, Subspace Transmission, Jovian pair.
	board[8] = property("asteroid-belt", ["Ceres", 140, 12]);
	board[9] = property("asteroid-belt", ["Vesta", 160, 14]);
	board[10] = { kind: "galaxy", name: "Whirlpool", price: 200, baseRent: 25 };
	board[11] = { kind: "card", name: "Subspace Transmission", deck: "transmission" };
	board[12] = property("jovian-system", ["Jupiter", 180, 16]);
	board[13] = property("jovian-system", ["Europa", 200, 18]);

	// Top side: Ringed Sector pair, Sombrero galaxy, Cosmic Anomaly, Ice Giants pair.
	board[15] = property("ringed-sector", ["Saturn", 220, 20]);
	board[16] = property("ringed-sector", ["Titan", 240, 22]);
	board[17] = { kind: "galaxy", name: "Sombrero", price: 200, baseRent: 25 };
	board[18] = { kind: "card", name: "Cosmic Anomaly", deck: "anomaly" };
	board[19] = property("ice-giants", ["Uranus", 260, 24]);
	board[20] = property("ice-giants", ["Neptune", 280, 26]);

	// Right side: Kuiper Edge pair, Triangulum galaxy, Subspace Transmission, Home Orbit pair.
	board[22] = property("kuiper-edge", ["Pluto", 300, 28]);
	board[23] = property("kuiper-edge", ["Eris", 320, 30]);
	board[24] = { kind: "galaxy", name: "Triangulum", price: 200, baseRent: 25 };
	board[25] = { kind: "card", name: "Subspace Transmission", deck: "transmission" };
	board[26] = property("home-orbit", ["Orbital Gateway", 350, 35]);
	board[27] = property("home-orbit", ["The Moon", 400, 50]);

	return board;
}

/** The canonical 28-space clockwise ring. Indexes are dense and total. */
export const BOARD: readonly Space[] = buildBoard();

/** Looks up a space by ring index, normalizing out-of-range input defensively. */
export function getSpace(index: number): Space {
	return BOARD[((index % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE] as Space;
}
