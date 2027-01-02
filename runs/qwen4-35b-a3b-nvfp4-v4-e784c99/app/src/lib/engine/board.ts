/**
 * The 28-space orbital ring — static, data-driven board configuration.
 *
 * Ring order is a game-rule invariant (docs/1-overview.md §2): corners at
 * 0 (Earth/GO), 7 (Wormhole Alpha), 14 (Black Hole), 21 (Wormhole Beta).
 * Each side follows the 6-tile rhythm: 2-property pair → Galaxy → Card →
 * 2-property pair. Geometry is a view-layer concern; the engine is ring-only.
 */
import { BOARD_LENGTH, type SectorGroup, type Space } from "./types";

/**
 * Six absolute rent tiers per docs/3-milestone-economy.md §2 (M2 economy):
 * [base, system-bonus 2×, outpost 1, outpost 2, outpost 3, starbase].
 * Documented two-way-door default: base ≈ 20% of price, rounded to 5 CR;
 * outpost 3 crowns at 6× and the Starbase at 8× (see types.ts mapping).
 */
function rentSchedule(price: number): readonly number[] {
	const base = Math.max(10, Math.round((price * 0.2) / 5) * 5);
	return [base, base * 2, base * 3, base * 4, base * 6, base * 8];
}

/**
 * Fixed Galaxy (Warp Gate) rent schedule indexed by Galaxies owned
 * (docs/3-milestone-economy.md §2): 1 → 25, 2 → 50, 3 → 100, 4 → 200 CR.
 * Mortgaged Galaxies do not count toward the scaling (M2 default).
 */
export const GALAXY_RENT: readonly number[] = [25, 50, 100, 200];

function property(index: number, name: string, group: SectorGroup, price: number): Space {
	return { index, name, kind: "property", group, price, rentTiers: rentSchedule(price) };
}

function galaxy(index: number, name: string, price: number): Space {
	return { index, name, kind: "galaxy", price };
}

export const BOARD: readonly Space[] = [
	{ index: 0, name: "Earth", kind: "earth" },
	property(1, "Mercury", "inner-rock", 60),
	property(2, "Venus", "inner-rock", 60),
	galaxy(3, "Andromeda", 200),
	{ index: 4, name: "Cosmic Anomaly", kind: "card", deck: "anomaly" },
	property(5, "Mars", "red-frontier", 100),
	property(6, "Phobos", "red-frontier", 100),
	{ index: 7, name: "Wormhole Alpha", kind: "wormhole", target: 21 },
	property(8, "Ceres", "asteroid-belt", 140),
	property(9, "Vesta", "asteroid-belt", 140),
	galaxy(10, "Whirlpool", 200),
	{ index: 11, name: "Subspace Transmission", kind: "card", deck: "transmission" },
	property(12, "Jupiter", "jovian-system", 180),
	property(13, "Europa", "jovian-system", 180),
	{ index: 14, name: "Black Hole", kind: "blackhole" },
	property(15, "Saturn", "ringed-sector", 220),
	property(16, "Titan", "ringed-sector", 220),
	galaxy(17, "Sombrero", 200),
	{ index: 18, name: "Cosmic Anomaly", kind: "card", deck: "anomaly" },
	property(19, "Uranus", "ice-giants", 260),
	property(20, "Neptune", "ice-giants", 260),
	{ index: 21, name: "Wormhole Beta", kind: "wormhole", target: 7 },
	property(22, "Pluto", "kuiper-edge", 300),
	property(23, "Eris", "kuiper-edge", 300),
	galaxy(24, "Triangulum", 200),
	{ index: 25, name: "Subspace Transmission", kind: "card", deck: "transmission" },
	property(26, "Orbital Gateway", "home-orbit", 350),
	property(27, "The Moon", "home-orbit", 400),
] as const satisfies readonly Space[];

if (BOARD.length !== BOARD_LENGTH) {
	throw new Error(`Board must contain exactly ${BOARD_LENGTH} spaces`);
}

/** Safe ring lookup with wrap-around; throws on non-finite input. */
export function getSpace(index: number): Space {
	if (!Number.isFinite(index)) {
		throw new Error(`Invalid ring index: ${index}`);
	}
	const wrapped = ((index % BOARD_LENGTH) + BOARD_LENGTH) % BOARD_LENGTH;
	const space = BOARD[wrapped];
	if (!space) {
		throw new Error(`Missing board space at ring index ${wrapped}`);
	}
	return space;
}

/** Corner ring indices (invariant). */
export const CORNER_INDICES: readonly number[] = [0, 7, 14, 21];

/** Earth (GO) Mission Grant — paid on pass-or-land (docs/1-overview.md §2). */
export const EARTH_GRANT_CR = 200;

/** All 16 property ring indices (Quick Start dealing pool, M3). */
export const PROPERTY_INDICES: readonly number[] = BOARD.filter((s) => s.kind === "property").map(
	(s) => s.index,
);

/** CSS custom-property token per sector group (Orbital Flight Deck ribbons). */
export const SECTOR_RIBBON_TOKEN: Readonly<Record<SectorGroup, string>> = {
	"inner-rock": "var(--sector-inner-rock)",
	"red-frontier": "var(--sector-red-frontier)",
	"asteroid-belt": "var(--sector-asteroid-belt)",
	"jovian-system": "var(--sector-jovian-system)",
	"ringed-sector": "var(--sector-ringed-sector)",
	"ice-giants": "var(--sector-ice-giants)",
	"kuiper-edge": "var(--sector-kuiper-edge)",
	"home-orbit": "var(--sector-home-orbit)",
};
