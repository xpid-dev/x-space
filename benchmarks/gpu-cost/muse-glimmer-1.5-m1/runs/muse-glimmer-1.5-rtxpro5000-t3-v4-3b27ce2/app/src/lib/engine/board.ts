import type { BoardSpace, CornerSpace, GalaxySpace, PropertySpace } from "./types";

export const BOARD_SIZE = 28;
export const EARTH_PAYOUT = 200;
export const BLACK_HOLE_ESCAPE_COST = 50;

function property(
	index: number,
	name: string,
	sector: PropertySpace["sector"],
	price: number,
	rent: readonly [number, number, number, number],
	emblem: string,
): PropertySpace {
	return { index, kind: "property", name, sector, price, rent, emblem };
}

function galaxy(
	index: number,
	name: string,
	sector: GalaxySpace["sector"],
	rent: readonly [number, number, number, number],
): GalaxySpace {
	return { index, kind: "galaxy", name, sector, rent, emblem: "galaxy" };
}

function corner(
	index: number,
	name: string,
	sector: CornerSpace["sector"],
	corner: CornerSpace["corner"],
	emblem: string,
): CornerSpace {
	return { index, kind: "corner", name, sector, corner, emblem };
}

/**
 * The 28-space clockwise ring from Earth (0). Each side between corners
 * follows the 2-property pair → Galaxy → Card → 2-property pair rhythm.
 * Geometry-agnostic: no grid coordinates live here.
 */
export const BOARD: readonly BoardSpace[] = [
	corner(0, "Earth", "home-orbit", "earth", "earth"),
	property(1, "Mercury", "inner-rock", 60, [12, 48, 120, 240], "mercury"),
	property(2, "Venus", "inner-rock", 60, [12, 48, 120, 240], "venus"),
	galaxy(3, "Andromeda", "inner-rock", [50, 150, 300, 450]),
	{
		index: 4,
		kind: "card",
		name: "Cosmic Anomaly",
		sector: "inner-rock",
		emblem: "anomaly",
		deck: "anomaly",
	},
	property(5, "Mars", "red-frontier", 100, [20, 80, 200, 400], "mars"),
	property(6, "Phobos", "red-frontier", 100, [20, 80, 200, 400], "phobos"),
	corner(7, "Wormhole Alpha", "red-frontier", "wormhole-alpha", "wormhole"),
	property(8, "Ceres", "asteroid-belt", 140, [28, 110, 280, 560], "ceres"),
	property(9, "Vesta", "asteroid-belt", 140, [28, 110, 280, 560], "vesta"),
	galaxy(10, "Whirlpool", "asteroid-belt", [75, 200, 400, 600]),
	{
		index: 11,
		kind: "card",
		name: "Subspace Transmission",
		sector: "asteroid-belt",
		emblem: "subspace",
		deck: "subspace",
	},
	property(12, "Jupiter", "jovian-system", 180, [36, 140, 350, 700], "jupiter"),
	property(13, "Europa", "jovian-system", 180, [36, 140, 350, 700], "europa"),
	corner(14, "Black Hole", "jovian-system", "black-hole", "blackhole"),
	property(15, "Saturn", "ringed-sector", 220, [44, 170, 430, 860], "saturn"),
	property(16, "Titan", "ringed-sector", 220, [44, 170, 430, 860], "titan"),
	galaxy(17, "Sombrero", "ringed-sector", [100, 250, 500, 750]),
	{
		index: 18,
		kind: "card",
		name: "Cosmic Anomaly",
		sector: "ringed-sector",
		emblem: "anomaly",
		deck: "anomaly",
	},
	property(19, "Uranus", "ice-giants", 260, [52, 200, 500, 1000], "uranus"),
	property(20, "Neptune", "ice-giants", 260, [52, 200, 500, 1000], "neptune"),
	corner(21, "Wormhole Beta", "ice-giants", "wormhole-beta", "wormhole"),
	property(22, "Pluto", "kuiper-edge", 300, [60, 230, 580, 1150], "pluto"),
	property(23, "Eris", "kuiper-edge", 300, [60, 230, 580, 1150], "eris"),
	galaxy(24, "Triangulum", "kuiper-edge", [125, 300, 600, 900]),
	{
		index: 25,
		kind: "card",
		name: "Subspace Transmission",
		sector: "kuiper-edge",
		emblem: "subspace",
		deck: "subspace",
	},
	property(26, "Orbital Gateway", "home-orbit", 350, [70, 270, 680, 1350], "gateway"),
	property(27, "The Moon", "home-orbit", 350, [70, 270, 680, 1350], "moon"),
];

export function spaceAt(index: number): BoardSpace {
	return BOARD[((index % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE] as BoardSpace;
}
