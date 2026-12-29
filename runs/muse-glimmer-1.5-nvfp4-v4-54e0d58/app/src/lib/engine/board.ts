import type { CardSpace, CornerSpace, GalaxySpace, PropertySpace, Space } from "./types";

export const BOARD_SIZE = 28;
export const EARTH_PAYOUT = 200;
export const WORMHOLE_WARP = 14;
export const FUEL_ESCAPE_COST = 50;
export const STARTING_CREDITS = 1500;

const corner = (
	index: number,
	name: string,
	cornerKind: CornerSpace["cornerKind"],
	description: string,
): CornerSpace => ({ kind: "corner", index, name, cornerKind, description });

const property = (
	index: number,
	name: string,
	colorGroup: string,
	price: number,
	rentTiers: number[],
): PropertySpace => ({ kind: "property", index, name, colorGroup, price, rentTiers });

const galaxy = (index: number, name: string, price: number, rentTiers: number[]): GalaxySpace => ({
	kind: "galaxy",
	index,
	name,
	price,
	rentTiers,
});

const card = (index: number, name: string, cardKind: CardSpace["cardKind"]): CardSpace => ({
	kind: "card",
	index,
	name,
	cardKind,
});

/**
 * The 28-space clockwise ring, starting at Earth (0). Each side follows
 * 2 properties -> galaxy -> card -> 2 properties. Geometry is a view-layer
 * concern; this table only fixes ring order and corner indices.
 */
export const BOARD: readonly Space[] = [
	corner(0, "Earth", "earth", "Mission Grant +200 when passing or landing"),
	property(1, "Mercury", "Inner Rock", 60, [2, 10, 30, 90, 270]),
	property(2, "Venus", "Inner Rock", 60, [2, 10, 30, 90, 270]),
	galaxy(3, "Andromeda", 200, [25, 50, 100, 200]),
	card(4, "Cosmic Anomaly", "cosmic-anomaly"),
	property(5, "Mars", "Red Frontier", 100, [6, 30, 90, 270, 810]),
	property(6, "Phobos", "Red Frontier", 100, [6, 30, 90, 270, 810]),
	corner(7, "Wormhole Alpha", "wormhole-alpha", "Warp +14 to Wormhole Beta"),
	property(8, "Ceres", "Asteroid Belt", 120, [8, 40, 120, 360, 1080]),
	property(9, "Vesta", "Asteroid Belt", 120, [8, 40, 120, 360, 1080]),
	galaxy(10, "Whirlpool", 300, [50, 100, 200, 400]),
	card(11, "Subspace Transmission", "subspace"),
	property(12, "Jupiter", "Jovian System", 140, [10, 50, 150, 450, 1350]),
	property(13, "Europa", "Jovian System", 140, [10, 50, 150, 450, 1350]),
	corner(14, "Black Hole", "black-hole", "Event Horizon trap: doubles or 50 fuel"),
	property(15, "Saturn", "Ringed Sector", 160, [12, 60, 180, 540, 1620]),
	property(16, "Titan", "Ringed Sector", 160, [12, 60, 180, 540, 1620]),
	galaxy(17, "Sombrero", 400, [75, 150, 300, 600]),
	card(18, "Cosmic Anomaly", "cosmic-anomaly"),
	property(19, "Uranus", "Ice Giants", 180, [14, 70, 210, 630, 1890]),
	property(20, "Neptune", "Ice Giants", 180, [14, 70, 210, 630, 1890]),
	corner(21, "Wormhole Beta", "wormhole-beta", "Warp +14 to Wormhole Alpha via Earth"),
	property(22, "Pluto", "Kuiper Edge", 200, [16, 80, 240, 720, 2160]),
	property(23, "Eris", "Kuiper Edge", 200, [16, 80, 240, 720, 2160]),
	galaxy(24, "Triangulum", 500, [100, 200, 400, 800]),
	card(25, "Subspace Transmission", "subspace"),
	property(26, "Orbital Gateway", "Home Orbit", 220, [18, 90, 270, 810, 2430]),
	property(27, "The Moon", "Home Orbit", 220, [18, 90, 270, 810, 2430]),
];

export function getSpace(index: number): Space {
	if (!Number.isInteger(index) || index < 0 || index >= BOARD_SIZE) {
		throw new Error(`Space index out of range: ${index}`);
	}
	return BOARD[index];
}
