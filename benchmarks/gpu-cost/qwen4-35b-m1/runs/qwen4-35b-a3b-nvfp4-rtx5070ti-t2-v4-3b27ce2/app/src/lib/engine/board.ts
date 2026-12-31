/**
 * The data-driven 28-space board (docs/1-overview.md §2).
 *
 * Ring order and corner indices (0 / 7 / 14 / 21) are invariants of the
 * game rules. Geometry is deliberately absent: rendered grid coordinates
 * are a view-layer concern so the board can adapt to any screen.
 *
 * Each side of the ring follows the symmetric 6-tile rhythm
 * "property pair → galaxy → card → property pair".
 */
import { BOARD_SIZE, type RentTiers, type SectorId, type Space } from "./types";

/** M1 documented default (ENGINEERING §1 two-way-door): 1,500 CR reserves. */
export const DEFAULT_STARTING_CREDITS = 1500;

/** Rent tier schedule derived from the list price (documented M1 default;
 *  Milestone 2 owns purchase/rent economy tuning). */
function tiers(price: number): RentTiers {
	const base = Math.max(4, Math.round(price / 12));
	return {
		base,
		system: base * 2,
		outposts: [base * 5, base * 15, base * 30],
		starbase: base * 50,
	};
}

function property(index: number, name: string, sector: SectorId, price: number): Space {
	return { index, name, kind: "property", sector, price, rent: tiers(price) };
}

/**
 * Canonical clockwise ring, indices 0–27.
 * 0 Earth (GO) · 7 Wormhole Alpha · 14 Black Hole · 21 Wormhole Beta ·
 * 27 The Moon (prime real estate).
 */
export const SPACES: readonly Space[] = [
	{ index: 0, name: "Earth", kind: "corner", cornerId: "earth" },
	property(1, "Mercury", "inner-rock", 60),
	property(2, "Venus", "inner-rock", 60),
	{ index: 3, name: "Andromeda", kind: "galaxy" },
	{ index: 4, name: "Cosmic Anomaly", kind: "card", deck: "anomaly" },
	property(5, "Mars", "red-frontier", 100),
	property(6, "Phobos", "red-frontier", 100),
	{ index: 7, name: "Wormhole Alpha", kind: "corner", cornerId: "wormhole-alpha" },
	property(8, "Ceres", "asteroid-belt", 120),
	property(9, "Vesta", "asteroid-belt", 120),
	{ index: 10, name: "Whirlpool", kind: "galaxy" },
	{ index: 11, name: "Subspace Transmission", kind: "card", deck: "subspace" },
	property(12, "Jupiter", "jovian-system", 140),
	property(13, "Europa", "jovian-system", 140),
	{ index: 14, name: "Black Hole", kind: "corner", cornerId: "blackhole" },
	property(15, "Saturn", "ringed-sector", 160),
	property(16, "Titan", "ringed-sector", 160),
	{ index: 17, name: "Sombrero", kind: "galaxy" },
	{ index: 18, name: "Cosmic Anomaly", kind: "card", deck: "anomaly" },
	property(19, "Uranus", "ice-giants", 180),
	property(20, "Neptune", "ice-giants", 180),
	{ index: 21, name: "Wormhole Beta", kind: "corner", cornerId: "wormhole-beta" },
	property(22, "Pluto", "kuiper-edge", 200),
	property(23, "Eris", "kuiper-edge", 200),
	{ index: 24, name: "Triangulum", kind: "galaxy" },
	{ index: 25, name: "Subspace Transmission", kind: "card", deck: "subspace" },
	property(26, "Orbital Gateway", "home-orbit", 220),
	property(27, "The Moon", "home-orbit", 280),
];

if (SPACES.length !== BOARD_SIZE) {
	throw new Error(`Board must contain exactly ${BOARD_SIZE} spaces`);
}

/** Guarded ring lookup (noUncheckedIndexedAccess-safe, no non-null assertions). */
export function spaceAt(index: number): Space {
	const normalized = ((index % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
	const space = SPACES[normalized];
	if (!space) {
		throw new Error(`Space ${normalized} is outside the ring`);
	}
	return space;
}

/** Wormhole destinations: forward-half warps, never chained on warp landings. */
export const WORMHOLE_WARP: Readonly<Record<"wormhole-alpha" | "wormhole-beta", number>> = {
	"wormhole-alpha": 21,
	"wormhole-beta": 7,
};

export const BLACK_HOLE_INDEX = 14;
export const EARTH_INDEX = 0;
