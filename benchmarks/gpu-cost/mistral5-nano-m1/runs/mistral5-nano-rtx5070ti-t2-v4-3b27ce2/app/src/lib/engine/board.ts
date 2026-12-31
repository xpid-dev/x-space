import {
	BLACK_HOLE_FUEL_COST,
	BLACK_HOLE_INDEX,
	BOARD_SIZE,
	CORNER_INDICES,
	EARTH_GRANT,
	EARTH_INDEX,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
	WORMHOLE_DISTANCE,
} from "./rules";
import type { GalaxySpace, PropertySpace, Sector, Space } from "./types";

export { BOARD_SIZE, CORNER_INDICES };

const sectorColors: Record<Sector, string> = {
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
	sector: Sector,
	price: number,
	rent: PropertySpace["rent"],
): PropertySpace {
	return { index, name, kind: "property", sector, price, rent, color: sectorColors[sector] };
}

function galaxy(
	index: number,
	name: string,
	sector: Sector,
	price: number,
	rent: GalaxySpace["rent"],
): GalaxySpace {
	return { index, name, kind: "galaxy", sector, price, rent, color: "var(--space-galaxy)" };
}

export const BOARD = Object.freeze([
	{
		index: EARTH_INDEX,
		name: "Earth",
		kind: "corner",
		corner: "earth",
		grant: EARTH_GRANT,
		color: "var(--corner-earth)",
	},
	property(1, "Mercury", "inner-rock", 60, [2, 10, 30, 90, 160]),
	property(2, "Venus", "inner-rock", 60, [4, 20, 60, 180, 320]),
	galaxy(3, "Andromeda", "inner-rock", 200, [25, 50, 100, 200]),
	{
		index: 4,
		name: "Cosmic Anomaly",
		kind: "card",
		cardType: "anomaly",
		readout: "Solar / gravity",
		color: "var(--space-anomaly)",
	},
	property(5, "Mars", "red-frontier", 100, [6, 30, 90, 270, 400]),
	property(6, "Phobos", "red-frontier", 100, [8, 40, 100, 300, 450]),
	{
		index: WORMHOLE_ALPHA_INDEX,
		name: "Wormhole Alpha",
		kind: "corner",
		corner: "wormhole",
		wormhole: "alpha",
		destination: (WORMHOLE_ALPHA_INDEX + WORMHOLE_DISTANCE) % BOARD_SIZE,
		color: "var(--corner-wormhole)",
	},
	property(8, "Ceres", "asteroid-belt", 120, [10, 50, 150, 450, 600]),
	property(9, "Vesta", "asteroid-belt", 120, [12, 60, 180, 500, 700]),
	galaxy(10, "Whirlpool", "asteroid-belt", 200, [25, 50, 100, 200]),
	{
		index: 11,
		name: "Subspace Transmission",
		kind: "card",
		cardType: "transmission",
		readout: "Mining / repair",
		color: "var(--space-subspace)",
	},
	property(12, "Jupiter", "jovian-system", 200, [14, 70, 200, 550, 800]),
	property(13, "Europa", "jovian-system", 200, [16, 80, 220, 600, 900]),
	{
		index: BLACK_HOLE_INDEX,
		name: "Black Hole",
		kind: "corner",
		corner: "black-hole",
		fuelCost: BLACK_HOLE_FUEL_COST,
		color: "var(--corner-blackhole)",
	},
	property(15, "Saturn", "ringed-sector", 240, [18, 90, 250, 700, 1000]),
	property(16, "Titan", "ringed-sector", 240, [20, 100, 280, 750, 1100]),
	galaxy(17, "Sombrero", "ringed-sector", 200, [25, 50, 100, 200]),
	{
		index: 18,
		name: "Cosmic Anomaly",
		kind: "card",
		cardType: "anomaly",
		readout: "Solar / gravity",
		color: "var(--space-anomaly)",
	},
	property(19, "Uranus", "ice-giants", 260, [22, 110, 300, 800, 1200]),
	property(20, "Neptune", "ice-giants", 260, [24, 120, 320, 850, 1300]),
	{
		index: WORMHOLE_BETA_INDEX,
		name: "Wormhole Beta",
		kind: "corner",
		corner: "wormhole",
		wormhole: "beta",
		destination: (WORMHOLE_BETA_INDEX + WORMHOLE_DISTANCE) % BOARD_SIZE,
		color: "var(--corner-wormhole)",
	},
	property(22, "Pluto", "kuiper-edge", 300, [26, 130, 350, 900, 1400]),
	property(23, "Eris", "kuiper-edge", 300, [28, 150, 380, 1000, 1500]),
	galaxy(24, "Triangulum", "kuiper-edge", 200, [25, 50, 100, 200]),
	{
		index: 25,
		name: "Subspace Transmission",
		kind: "card",
		cardType: "transmission",
		readout: "Mining / repair",
		color: "var(--space-subspace)",
	},
	property(26, "Orbital Gateway", "home-orbit", 350, [30, 160, 400, 1100, 1600]),
	property(27, "The Moon", "home-orbit", 400, [35, 180, 450, 1200, 1800]),
] as const satisfies readonly Space[]);

export function getSpace(index: number): Space {
	if (!Number.isInteger(index) || index < 0 || index >= BOARD_SIZE) {
		throw new RangeError(`Unknown board space: ${index}`);
	}
	const space = BOARD[index];
	if (!space) throw new RangeError(`Board entry missing: ${index}`);
	return space;
}
