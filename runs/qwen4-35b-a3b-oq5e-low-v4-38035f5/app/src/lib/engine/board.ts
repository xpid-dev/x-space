/**
 * Space Monopoly — the data-driven 28-space board (docs/1-overview.md §2).
 *
 * Canonical clockwise ring: corners at 0 (Earth/GO), 7 (Wormhole Alpha), 14 (Black Hole),
 * 21 (Wormhole Beta); The Moon (27) closes the Home Orbit pair adjacent to Earth.
 * Geometry-agnostic: rendered grid coordinates are a view-layer concern.
 *
 * Each side follows the 6-tile rhythm: 2-property pair → Galaxy → Card → 2-property pair.
 * Prices/rent follow the documented M1 baseline curve (`rentTiersFor`); the economy
 * milestone owns refinement, never silent reinterpretation (docs/ENGINEERING.md §2).
 */
import type {
	CardDeck,
	CardSpace,
	CornerSpace,
	GalaxySpace,
	PropertySpace,
	SectorId,
	Space,
	SpaceVariant,
} from "./types";
import {
	BLACK_HOLE_INDEX,
	BOARD_SIZE,
	EARTH_INDEX,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
} from "./types";

/** M1 baseline rent curve: [base, 1 outpost, 2 outposts, 3 outposts, starbase]. */
const RENT_MULTIPLIERS = [1, 5, 12, 25, 40] as const;

function rentTiersFor(price: number): readonly number[] {
	const base = price / 6;
	return RENT_MULTIPLIERS.map((multiplier) => Math.round(base * multiplier));
}

const SECTOR_RIBBON: Record<SectorId, string> = {
	"inner-rock": "var(--sector-inner-rock)",
	"red-frontier": "var(--sector-red-frontier)",
	"asteroid-belt": "var(--sector-asteroid-belt)",
	"jovian-system": "var(--sector-jovian-system)",
	"ringed-sector": "var(--sector-ringed-sector)",
	"ice-giants": "var(--sector-ice-giants)",
	"kuiper-edge": "var(--sector-kuiper-edge)",
	"home-orbit": "var(--sector-home-orbit)",
};

function property(
	index: number,
	name: string,
	shortName: string,
	sector: SectorId,
	emblem: Space["emblem"],
	price: number,
): PropertySpace {
	return {
		index,
		name,
		shortName,
		kind: "property",
		emblem,
		sector,
		price,
		rentTiers: rentTiersFor(price),
		ribbonVar: SECTOR_RIBBON[sector],
	};
}

function galaxy(index: number, name: string, shortName: string, price = 200): GalaxySpace {
	return {
		index,
		name,
		// Narrow plates show shortName; catalog IDs keep phone typography unbroken
		// and match the dispatch-code policy of every other sector label.
		shortName,
		kind: "galaxy",
		emblem: "galaxy",
		price,
		ribbonVar: "var(--space-galaxy)",
	};
}

function card(index: number, deck: CardDeck): CardSpace {
	const anomaly = deck === "anomaly";
	return {
		index,
		name: anomaly ? "Cosmic Anomaly" : "Subspace Transmission",
		shortName: anomaly ? "ANOMALY" : "SUBSPACE",
		kind: "card",
		emblem: anomaly ? "anomaly" : "subspace",
		deck,
		ribbonVar: anomaly ? "var(--space-anomaly)" : "var(--space-subspace)",
	};
}

function corner(
	index: number,
	name: string,
	shortName: string,
	kind: CornerSpace["kind"],
	emblem: Space["emblem"],
	ribbonVar: string,
): CornerSpace {
	return { index, name, shortName, kind, emblem, ribbonVar };
}

/** The 28 canonical ring spaces, clockwise from Earth (index 0). */
export const SPACES: readonly SpaceVariant[] = [
	// ——— Corner 00: Earth (GO) ———
	corner(EARTH_INDEX, "Earth", "EARTH", "earth", "earth", "var(--corner-earth)"),
	// Side 1 · Inner Rock → Red Frontier
	property(1, "Mercury", "MERCURY", "inner-rock", "cratered", 60),
	property(2, "Venus", "VENUS", "inner-rock", "crescent", 80),
	galaxy(3, "Andromeda", "M31"),
	card(4, "anomaly"),
	property(5, "Mars", "MARS", "red-frontier", "planet", 100),
	property(6, "Phobos", "PHOBOS", "red-frontier", "asteroid", 110),
	// ——— Corner 07: Wormhole Alpha ———
	// Short names avoid the mid-word plate break seen with "WORMHOLE-A" (QA-R1-3).
	corner(
		WORMHOLE_ALPHA_INDEX,
		"Wormhole Alpha",
		"WORM-A",
		"wormhole",
		"wormhole",
		"var(--corner-wormhole)",
	),
	// Side 2 · Asteroid Belt → Jovian System
	property(8, "Ceres", "CERES", "asteroid-belt", "asteroid", 140),
	property(9, "Vesta", "VESTA", "asteroid-belt", "cratered", 160),
	galaxy(10, "Whirlpool", "M51"),
	card(11, "subspace"),
	property(12, "Jupiter", "JUPITER", "jovian-system", "planet", 200),
	property(13, "Europa", "EUROPA", "jovian-system", "ice", 220),
	// ——— Corner 14: Black Hole (Jail / Event Horizon) ———
	corner(
		BLACK_HOLE_INDEX,
		"Black Hole",
		"BLACK HOLE",
		"blackhole",
		"blackhole",
		"var(--corner-blackhole)",
	),
	// Side 3 · Ringed Sector → Ice Giants
	property(15, "Saturn", "SATURN", "ringed-sector", "ringed", 260),
	property(16, "Titan", "TITAN", "ringed-sector", "crescent", 280),
	galaxy(17, "Sombrero", "M104"),
	card(18, "anomaly"),
	property(19, "Uranus", "URANUS", "ice-giants", "ice", 320),
	property(20, "Neptune", "NEPTUNE", "ice-giants", "ice", 340),
	// ——— Corner 21: Wormhole Beta ———
	corner(
		WORMHOLE_BETA_INDEX,
		"Wormhole Beta",
		"WORM-B",
		"wormhole",
		"wormhole",
		"var(--corner-wormhole)",
	),
	// Side 4 · Kuiper Edge → Home Orbit
	property(22, "Pluto", "PLUTO", "kuiper-edge", "dwarf", 380),
	property(23, "Eris", "ERIS", "kuiper-edge", "dwarf", 400),
	galaxy(24, "Triangulum", "M33"),
	card(25, "subspace"),
	property(26, "Orbital Gateway", "GATEWAY", "home-orbit", "gateway", 440),
	property(27, "The Moon", "MOON", "home-orbit", "moon", 500),
];

if (SPACES.length !== BOARD_SIZE) {
	throw new Error(`Board must contain exactly ${BOARD_SIZE} spaces, found ${SPACES.length}`);
}

/** Guarded ring accessor (noUncheckedIndexedAccess-safe, no non-null assertions). */
export function spaceAt(index: number): SpaceVariant {
	const space = SPACES[((index % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE];
	if (!space) {
		throw new Error(`No space at ring index ${index}`);
	}
	return space;
}

/** Sector id → the two ring indices forming its color pair (System Bonus / Starbase gate). */
const SECTOR_PAIRS: ReadonlyMap<SectorId, readonly [number, number]> = (() => {
	const buckets = new Map<SectorId, number[]>();
	for (const space of SPACES) {
		if (space.kind === "property") {
			const bucket = buckets.get(space.sector);
			if (bucket) {
				bucket.push(space.index);
			} else {
				buckets.set(space.sector, [space.index]);
			}
		}
	}
	const pairs = new Map<SectorId, readonly [number, number]>();
	for (const [sector, indices] of buckets) {
		const [first, second] = indices;
		if (indices.length === 2 && first !== undefined && second !== undefined) {
			pairs.set(sector, [first, second]);
		}
	}
	return pairs;
})();

/** The two ring indices of a sector's color pair, or null for non-pair sectors. */
export function sectorPair(sector: SectorId): readonly [number, number] | null {
	return SECTOR_PAIRS.get(sector) ?? null;
}
