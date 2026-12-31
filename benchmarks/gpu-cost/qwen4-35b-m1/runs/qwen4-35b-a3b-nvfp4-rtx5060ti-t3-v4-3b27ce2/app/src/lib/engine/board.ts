/**
 * Data-driven 28-space board configuration (docs/1-overview.md §2).
 *
 * Ring order and corner indices (0 Earth / 7 Wormhole Alpha / 14 Black Hole /
 * 21 Wormhole Beta) are invariants of the rules. Rendered geometry is a
 * view-layer concern — this module is geometry-agnostic.
 *
 * Pure TypeScript — zero Svelte/DOM imports.
 */

import type {
	CardDeck,
	CornerSpace,
	GalaxySpace,
	PropertySpace,
	RentTiers,
	SectorGroup,
	Space,
} from "./types";

export const BOARD_SIZE = 28;

export const EARTH_INDEX = 0;
export const WORMHOLE_ALPHA_INDEX = 7;
export const BLACKHOLE_INDEX = 14;
export const WORMHOLE_BETA_INDEX = 21;

/** Each wormhole warps the ship forward half the board. */
export const WORMHOLE_OFFSET = BOARD_SIZE / 2;

/** Mission Grant credited for passing or landing on Earth. */
export const EARTH_GRANT = 200;

/** Starting credit reserve (documented two-way-door default; M1 has no economy). */
export const STARTING_CREDITS = 1500;

/** Thruster fuel cost to burn free of the Event Horizon. */
export const FUEL_COST = 50;

/**
 * Auto-pay semantics (two-way-door default, pinned per RFC review):
 * on every trapped roll where `blackHoleTurns` (after increment) reaches
 * AUTO_PAY_TURN or beyond, the engine attempts to burn fuel automatically.
 * If credits < FUEL_COST the ship stays trapped and retries on each further
 * trapped roll (credits can rise via future card decks).
 */
export const BLACKHOLE_AUTO_PAY_TURN = 3;

/** Canonical corner positions on the clockwise ring. */
export const CORNER_INDICES: readonly number[] = [
	EARTH_INDEX,
	WORMHOLE_ALPHA_INDEX,
	BLACKHOLE_INDEX,
	WORMHOLE_BETA_INDEX,
];

export interface SectorMeta {
	readonly label: string;
	/** CSS custom property carrying the sector ribbon color. */
	readonly colorVar: string;
}

export const SECTOR_GROUPS: Readonly<Record<SectorGroup, SectorMeta>> = {
	"inner-rock": { label: "Inner Rock", colorVar: "var(--sector-inner-rock)" },
	"red-frontier": { label: "Red Frontier", colorVar: "var(--sector-red-frontier)" },
	"asteroid-belt": { label: "Asteroid Belt", colorVar: "var(--sector-asteroid-belt)" },
	"jovian-system": { label: "Jovian System", colorVar: "var(--sector-jovian-system)" },
	"ringed-sector": { label: "Ringed Sector", colorVar: "var(--sector-ringed-sector)" },
	"ice-giants": { label: "Ice Giants", colorVar: "var(--sector-ice-giants)" },
	"kuiper-edge": { label: "Kuiper Edge", colorVar: "var(--sector-kuiper-edge)" },
	"home-orbit": { label: "Home Orbit", colorVar: "var(--sector-home-orbit)" },
};

/** Accent CSS variable for any space (sector ribbon / special signature). */
export function accentForSpace(space: Space): string {
	if (space.kind === "property") return SECTOR_GROUPS[space.group].colorVar;
	if (space.kind === "galaxy") return "var(--space-galaxy)";
	if (space.kind === "card") {
		return space.deck === "anomaly" ? "var(--space-anomaly)" : "var(--space-subspace)";
	}
	switch (space.corner) {
		case "earth":
			return "var(--corner-earth)";
		case "wormhole-alpha":
		case "wormhole-beta":
			return "var(--corner-wormhole)";
		case "blackhole":
			return "var(--corner-blackhole)";
	}
}

function property(
	index: number,
	name: string,
	group: SectorGroup,
	price: number,
	baseRent: number,
): PropertySpace {
	const rents: RentTiers = [baseRent, baseRent * 5, baseRent * 10, baseRent * 20, baseRent * 40];
	return { index, name, kind: "property", group, price, rents };
}

function galaxy(index: number, name: string, price: number): GalaxySpace {
	return { index, name, kind: "galaxy", price, rents: [40, 80, 120, 160, 200] };
}

function card(index: number, name: string, deck: CardDeck): Space {
	return { index, name, kind: "card", deck };
}

function corner(
	index: number,
	name: string,
	space: Omit<CornerSpace, "index" | "name" | "kind">,
): Space {
	return { index, name, kind: "corner", ...space };
}

/**
 * The full 28-space clockwise ring.
 *
 * Per-side rhythm (docs/1-overview.md §2): 2-property pair → Galaxy → Card →
 * 2-property pair. Anomaly transmissions sit on sides 1 & 3, Subspace
 * Transmissions on sides 2 & 4 (the only reading consistent with the 28-space
 * count: 16 properties + 4 galaxies + 4 card spaces + 4 corners).
 */
export const BOARD: readonly Space[] = [
	// Side 1 — Earth corner, then Inner Rock pair, Andromeda, Cosmic Anomaly, Red Frontier pair.
	corner(EARTH_INDEX, "Earth", { corner: "earth", grant: EARTH_GRANT }),
	property(1, "Mercury", "inner-rock", 60, 12),
	property(2, "Venus", "inner-rock", 80, 16),
	galaxy(3, "Andromeda", 150),
	card(4, "Cosmic Anomaly", "anomaly"),
	property(5, "Mars", "red-frontier", 100, 20),
	property(6, "Phobos", "red-frontier", 120, 24),
	// Side 2 — Wormhole Alpha corner, Asteroid Belt pair, Whirlpool, Subspace, Jovian pair.
	corner(WORMHOLE_ALPHA_INDEX, "Wormhole Alpha", {
		corner: "wormhole-alpha",
		warpTo: WORMHOLE_BETA_INDEX,
	}),
	property(8, "Ceres", "asteroid-belt", 140, 28),
	property(9, "Vesta", "asteroid-belt", 160, 32),
	galaxy(10, "Whirlpool", 150),
	card(11, "Subspace Transmission", "subspace"),
	property(12, "Jupiter", "jovian-system", 180, 36),
	property(13, "Europa", "jovian-system", 200, 40),
	// Side 3 — Black Hole corner, Ringed Sector pair, Sombrero, Cosmic Anomaly, Ice Giants pair.
	corner(BLACKHOLE_INDEX, "Black Hole", { corner: "blackhole" }),
	property(15, "Saturn", "ringed-sector", 220, 44),
	property(16, "Titan", "ringed-sector", 240, 48),
	galaxy(17, "Sombrero", 150),
	card(18, "Cosmic Anomaly", "anomaly"),
	property(19, "Uranus", "ice-giants", 260, 52),
	property(20, "Neptune", "ice-giants", 280, 56),
	// Side 4 — Wormhole Beta corner, Kuiper Edge pair, Triangulum, Subspace, Home Orbit pair.
	corner(WORMHOLE_BETA_INDEX, "Wormhole Beta", {
		corner: "wormhole-beta",
		warpTo: WORMHOLE_ALPHA_INDEX,
	}),
	property(22, "Pluto", "kuiper-edge", 300, 60),
	property(23, "Eris", "kuiper-edge", 320, 64),
	galaxy(24, "Triangulum", 150),
	card(25, "Subspace Transmission", "subspace"),
	property(26, "Orbital Gateway", "home-orbit", 350, 70),
	property(27, "The Moon", "home-orbit", 400, 80),
];

/** Bounds-checked ring lookup. Throws on out-of-ring indices. */
export function getSpace(index: number): Space {
	if (!Number.isInteger(index) || index < 0 || index >= BOARD_SIZE) {
		throw new Error(`Space index ${index} is outside the 0–${BOARD_SIZE - 1} ring`);
	}
	const space = BOARD[index];
	if (!space) {
		throw new Error(`Board is missing space ${index}`);
	}
	return space;
}

export function isCornerIndex(index: number): boolean {
	return CORNER_INDICES.includes(index);
}
