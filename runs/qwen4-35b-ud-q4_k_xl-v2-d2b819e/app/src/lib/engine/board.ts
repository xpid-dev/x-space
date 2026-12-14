/**
 * The 28-space board: a data-driven 8×8 CSS Grid perimeter.
 *
 * The loop runs clockwise from Earth (bottom-right corner, space 0):
 * left along the bottom edge → up the left edge → right along the top
 * edge → down the right edge → home to Earth. Each side carries the
 * symmetric 6-tile rhythm: property pair → galaxy → card → property pair.
 */
import type { CardDeck, CornerKind, PropertyGroupId, Space } from "./types";

export const BOARD_SIZE = 28;

export const EARTH_INDEX = 0;
export const WORMHOLE_ALPHA_INDEX = 7;
export const BLACK_HOLE_INDEX = 14;
export const WORMHOLE_BETA_INDEX = 21;

/** Wormholes fling the ship forward exactly half the board. */
export const WARP_DISTANCE = 14;

/** Two-way-door defaults (documented in docs/2-milestone-poc.md scope). */
export const EARTH_GRANT = 200;
export const START_CREDITS = 1500;
export const BLACK_HOLE_FUEL_COST = 100;

/**
 * Warp Gate (Galaxy) economy — Milestone 2 two-way-door defaults:
 * flat 200 CR list price (railroad-style), tolls scaling 25/50/100/200 by
 * how many Galaxies the owner controls, no buildings allowed on Galaxies.
 */
export const GALAXY_PRICE = 200;
export const GALAXY_RENT_BY_COUNT: readonly [number, number, number, number, number] = [
	0, 25, 50, 100, 200,
];

/** Outpost construction cost; a Starbase (tier 4) costs STARBASE_COST. */
export const OUTPOST_COST = 100;
export const STARBASE_COST = 500;
/** Selling a building refunds half its construction cost. */
export const SELL_REFUND_RATE = 0.5;
/** Mortgaging raises half the purchase price; unmortgaging adds 10% interest. */
export const MORTGAGE_RATE = 0.5;
export const UNMORTGAGE_INTEREST = 0.1;
/** A Starbase may only be raised after 3 Outposts stand on the planet. */
export const MAX_OUTPOSTS = 3;

/**
 * Fast-Pace Modifier constants (Milestone 3). All modifiers default OFF —
 * these only apply when the Setup screen explicitly enables them.
 */
/** Turn Limit: the match ends when this many full rounds complete. */
export const TURN_LIMIT_ROUNDS = 20;
/** Hostile Takeover: the buyout costs this multiple of the list price. */
export const TAKEOVER_MULTIPLIER = 2;
/** Quick Start: unowned planets dealt to each player at launch. */
export const QUICK_START_DEALS = 2;

/**
 * Solar Contraction (Milestone 4 escalation rule, documented in-game):
 * the dying star's output forces everyone outward, so late-round tolls
 * intensify. After `RENT_ESCALATION_START_ROUND` full rounds, every rent
 * (planets, moons, and Warp Gate tolls alike) scales by +25% per additional
 * round, capped at 5×. This keeps standard matches converging by elimination
 * instead of stalling on Mission Grant inflation — no hidden round caps.
 */
export const RENT_ESCALATION_START_ROUND = 12;
export const RENT_ESCALATION_STEP = 0.25;
export const RENT_ESCALATION_CAP = 5;

export interface PropertyGroupMeta {
	readonly label: string;
	/** Neon accent for the tile color bar (Milestone 2+ ownership UI). */
	readonly color: string;
}

export const PROPERTY_GROUPS: Readonly<Record<PropertyGroupId, PropertyGroupMeta>> = {
	"inner-rock": { label: "Inner Rock", color: "#9ca3af" },
	"red-frontier": { label: "Red Frontier", color: "#ef4444" },
	"asteroid-belt": { label: "Asteroid Belt", color: "#d97706" },
	"jovian-system": { label: "Jovian System", color: "#f97316" },
	"ringed-sector": { label: "Ringed Sector", color: "#eab308" },
	"ice-giants": { label: "Ice Giants", color: "#0ea5e9" },
	"kuiper-edge": { label: "Kuiper Edge", color: "#8b5cf6" },
	"home-orbit": { label: "Home Orbit", color: "#ec4899" },
};

const property = (
	index: number,
	name: string,
	row: number,
	col: number,
	group: PropertyGroupId,
	price: number,
	rentTiers: [number, number, number, number, number],
): Space => ({ kind: "property", index, name, row, col, group, price, rentTiers });

const galaxy = (index: number, name: string, row: number, col: number): Space => ({
	kind: "galaxy",
	index,
	name,
	row,
	col,
	price: GALAXY_PRICE,
});

const card = (index: number, name: string, row: number, col: number, deck: CardDeck): Space => ({
	kind: "card",
	index,
	name,
	row,
	col,
	deck,
});

const corner = (
	index: number,
	name: string,
	row: number,
	col: number,
	kind: "earth" | "wormhole" | "black-hole",
	cornerKind: CornerKind,
): Space => ({ kind, index, name, row, col, corner: cornerKind });

/**
 * All 28 spaces in travel order. Grid coordinates use row 0 = top,
 * col 0 = left, matching CSS Grid's `grid-row` / `grid-column`.
 */
export const BOARD: readonly Space[] = [
	// Bottom edge, right → left (Earth is the GO corner, bottom-right).
	corner(0, "Earth", 7, 7, "earth", "earth"),
	property(1, "Mercury", 7, 6, "inner-rock", 60, [4, 20, 60, 180, 320]),
	property(2, "Venus", 7, 5, "inner-rock", 100, [8, 40, 100, 300, 450]),
	galaxy(3, "Andromeda", 7, 4),
	card(4, "Cosmic Anomaly", 7, 3, "cosmic-anomaly"),
	property(5, "Mars", 7, 2, "red-frontier", 140, [10, 50, 150, 450, 625]),
	property(6, "Phobos", 7, 1, "red-frontier", 160, [12, 60, 180, 500, 700]),
	// Left edge, bottom → top.
	corner(7, "Wormhole Alpha", 7, 0, "wormhole", "wormhole-alpha"),
	property(8, "Ceres", 6, 0, "asteroid-belt", 180, [14, 70, 200, 550, 750]),
	property(9, "Vesta", 5, 0, "asteroid-belt", 200, [16, 80, 220, 600, 800]),
	galaxy(10, "Whirlpool", 4, 0),
	card(11, "Subspace Transmission", 3, 0, "subspace-transmission"),
	property(12, "Jupiter", 2, 0, "jovian-system", 220, [18, 90, 250, 700, 875]),
	property(13, "Europa", 1, 0, "jovian-system", 240, [20, 100, 280, 750, 925]),
	// Top edge, left → right.
	corner(14, "Black Hole", 0, 0, "black-hole", "black-hole"),
	property(15, "Saturn", 0, 1, "ringed-sector", 260, [22, 110, 300, 800, 975]),
	property(16, "Titan", 0, 2, "ringed-sector", 280, [24, 120, 330, 850, 1025]),
	galaxy(17, "Sombrero", 0, 3),
	card(18, "Cosmic Anomaly", 0, 4, "cosmic-anomaly"),
	property(19, "Uranus", 0, 5, "ice-giants", 300, [26, 130, 360, 900, 1100]),
	property(20, "Neptune", 0, 6, "ice-giants", 320, [28, 140, 390, 950, 1150]),
	// Right edge, top → bottom.
	corner(21, "Wormhole Beta", 0, 7, "wormhole", "wormhole-beta"),
	property(22, "Pluto", 1, 7, "kuiper-edge", 340, [30, 150, 450, 1000, 1200]),
	property(23, "Eris", 2, 7, "kuiper-edge", 360, [32, 160, 480, 1050, 1250]),
	galaxy(24, "Triangulum", 3, 7),
	card(25, "Subspace Transmission", 4, 7, "subspace-transmission"),
	property(26, "Orbital Gateway", 5, 7, "home-orbit", 380, [35, 175, 500, 1100, 1300]),
	property(27, "The Moon", 6, 7, "home-orbit", 400, [50, 200, 600, 1400, 2000]),
];

/** Wrap any index into 0–27 (handles negative and overflow). */
export function wrap(index: number): number {
	return ((index % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
}

/** Look up a space by index, wrapping into range. */
export function spaceAt(index: number): Space {
	return BOARD[wrap(index)]!;
}

export type BoardSide = "bottom" | "left" | "top" | "right" | "corner";

/** Which physical edge a tile sits on — drives color-bar orientation in the UI. */
export function sideOf(space: Space): BoardSide {
	const { row, col } = space;
	if ((row === 0 || row === 7) && (col === 0 || col === 7)) return "corner";
	if (row === 7) return "bottom";
	if (row === 0) return "top";
	if (col === 0) return "left";
	return "right";
}
