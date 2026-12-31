import type { SectorGroup, Space } from "./types";

/** Ring length — a hard invariant of the game rules. */
export const BOARD_SIZE = 28;

/** Canonical corner ring indices. */
export const CORNER_INDICES = {
	earth: 0,
	wormholeAlpha: 7,
	blackhole: 14,
	wormholeBeta: 21,
} as const;

/** Sector ribbon token per group (CSS custom property name in `src/app.css`). */
export const SECTOR_TOKEN: Record<SectorGroup, string> = {
	"inner-rock": "--sector-inner-rock",
	"red-frontier": "--sector-red-frontier",
	"asteroid-belt": "--sector-asteroid-belt",
	"jovian-system": "--sector-jovian-system",
	"ringed-sector": "--sector-ringed-sector",
	"ice-giants": "--sector-ice-giants",
	"kuiper-edge": "--sector-kuiper-edge",
	"home-orbit": "--sector-home-orbit",
};

function property(index: number, name: string, group: SectorGroup, price: number): Space {
	return { kind: "property", index, name, group, price, rentTiers: [Math.round(price * 0.1)] };
}

function galaxy(index: number, name: string): Space {
	return { kind: "galaxy", index, name };
}

function card(index: number, name: string, deck: "anomaly" | "subspace"): Space {
	return { kind: "card", index, name, deck };
}

/**
 * The 28-space clockwise ring. Corners at 0/7/14/21; each side follows the
 * symmetrical rhythm: 2 properties → Galaxy → Card → 2 properties.
 * Geometry-agnostic: rendered grid coordinates are a view-layer concern.
 */
export const BOARD: readonly Space[] = [
	// South run (Earth → Wormhole Alpha), clockwise from bottom-right.
	{ kind: "corner", index: 0, name: "Earth", corner: "earth" },
	property(1, "Mercury", "inner-rock", 60),
	property(2, "Venus", "inner-rock", 100),
	galaxy(3, "Andromeda"),
	card(4, "Cosmic Anomaly", "anomaly"),
	property(5, "Mars", "red-frontier", 140),
	property(6, "Phobos", "red-frontier", 140),
	{ kind: "corner", index: 7, name: "Wormhole Alpha", corner: "wormhole-alpha" },
	property(8, "Ceres", "asteroid-belt", 180),
	property(9, "Vesta", "asteroid-belt", 180),
	galaxy(10, "Whirlpool"),
	card(11, "Subspace Transmission", "subspace"),
	property(12, "Jupiter", "jovian-system", 220),
	property(13, "Europa", "jovian-system", 220),
	{ kind: "corner", index: 14, name: "Black Hole", corner: "blackhole" },
	property(15, "Saturn", "ringed-sector", 260),
	property(16, "Titan", "ringed-sector", 260),
	galaxy(17, "Sombrero"),
	card(18, "Cosmic Anomaly", "anomaly"),
	property(19, "Uranus", "ice-giants", 300),
	property(20, "Neptune", "ice-giants", 300),
	{ kind: "corner", index: 21, name: "Wormhole Beta", corner: "wormhole-beta" },
	property(22, "Pluto", "kuiper-edge", 340),
	property(23, "Eris", "kuiper-edge", 350),
	galaxy(24, "Triangulum"),
	card(25, "Subspace Transmission", "subspace"),
	property(26, "Orbital Gateway", "home-orbit", 400),
	property(27, "The Moon", "home-orbit", 450),
];

/** Fetch a space by ring index (wraps defensively). */
export function spaceAt(index: number): Space {
	const ring = ((index % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
	const space = BOARD[ring];
	if (!space) {
		throw new Error(`Board invariant violated: no space at ring index ${ring}`);
	}
	return space;
}
