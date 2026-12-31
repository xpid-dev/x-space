import type { PropertySpace, RentSchedule, Space } from "./types";

const rents = (
	base: number,
	outpost1: number,
	outpost2: number,
	outpost3: number,
	starbase: number,
): RentSchedule => ({ base, outpost1, outpost2, outpost3, starbase });

const property = (
	index: number,
	name: string,
	group: PropertySpace["group"],
	price: number,
	schedule: RentSchedule,
): PropertySpace => ({
	index,
	name,
	group,
	price,
	rents: schedule,
	accent: group,
	kind: "property",
});

/** Canonical clockwise ring. Rendered coordinates intentionally do not live here. */
export const BOARD: readonly Space[] = [
	{ index: 0, name: "Earth", accent: "earth", price: 0, kind: "corner", corner: "earth" },
	property(1, "Mercury", "inner-rock", 60, rents(2, 10, 30, 90, 160)),
	property(2, "Venus", "inner-rock", 60, rents(4, 20, 60, 180, 320)),
	{
		index: 3,
		name: "Andromeda",
		accent: "galaxy",
		price: 200,
		kind: "galaxy",
		group: "galaxy",
		baseRent: 25,
		galaxyRents: [25, 50, 100, 200, 400],
	},
	{ index: 4, name: "Cosmic Anomaly", accent: "anomaly", price: 0, kind: "card", deck: "anomaly" },
	property(5, "Mars", "red-frontier", 100, rents(6, 30, 90, 270, 450)),
	property(6, "Phobos", "red-frontier", 100, rents(8, 40, 100, 300, 500)),
	{
		index: 7,
		name: "Wormhole Alpha",
		accent: "wormhole",
		price: 0,
		kind: "corner",
		corner: "wormhole-alpha",
	},
	property(8, "Ceres", "asteroid-belt", 140, rents(10, 50, 150, 450, 700)),
	property(9, "Vesta", "asteroid-belt", 140, rents(12, 60, 180, 500, 800)),
	{
		index: 10,
		name: "Whirlpool",
		accent: "galaxy",
		price: 200,
		kind: "galaxy",
		group: "galaxy",
		baseRent: 25,
		galaxyRents: [25, 50, 100, 200, 400],
	},
	{
		index: 11,
		name: "Subspace Transmission",
		accent: "subspace",
		price: 0,
		kind: "card",
		deck: "transmission",
	},
	property(12, "Jupiter", "jovian-system", 180, rents(14, 70, 200, 600, 900)),
	property(13, "Europa", "jovian-system", 180, rents(16, 80, 220, 650, 1000)),
	{
		index: 14,
		name: "Black Hole",
		accent: "black-hole",
		price: 0,
		kind: "corner",
		corner: "black-hole",
	},
	property(15, "Saturn", "ringed-sector", 220, rents(18, 90, 250, 700, 1100)),
	property(16, "Titan", "ringed-sector", 220, rents(20, 100, 300, 800, 1200)),
	{
		index: 17,
		name: "Sombrero",
		accent: "galaxy",
		price: 200,
		kind: "galaxy",
		group: "galaxy",
		baseRent: 25,
		galaxyRents: [25, 50, 100, 200, 400],
	},
	{ index: 18, name: "Cosmic Anomaly", accent: "anomaly", price: 0, kind: "card", deck: "anomaly" },
	property(19, "Uranus", "ice-giants", 260, rents(22, 110, 300, 850, 1300)),
	property(20, "Neptune", "ice-giants", 260, rents(24, 120, 350, 900, 1400)),
	{
		index: 21,
		name: "Wormhole Beta",
		accent: "wormhole",
		price: 0,
		kind: "corner",
		corner: "wormhole-beta",
	},
	property(22, "Pluto", "kuiper-edge", 300, rents(26, 130, 400, 950, 1500)),
	property(23, "Eris", "kuiper-edge", 300, rents(28, 150, 450, 1000, 1600)),
	{
		index: 24,
		name: "Triangulum",
		accent: "galaxy",
		price: 200,
		kind: "galaxy",
		group: "galaxy",
		baseRent: 25,
		galaxyRents: [25, 50, 100, 200, 400],
	},
	{
		index: 25,
		name: "Subspace Transmission",
		accent: "subspace",
		price: 0,
		kind: "card",
		deck: "transmission",
	},
	property(26, "Orbital Gateway", "home-orbit", 320, rents(30, 160, 500, 1100, 1800)),
	property(27, "The Moon", "home-orbit", 400, rents(32, 180, 550, 1200, 2000)),
];

export const BOARD_SIZE = 28;
export const EARTH_INDEX = 0;
export const BLACK_HOLE_INDEX = 14;

export function getSpace(index: number): Space {
	if (!Number.isInteger(index) || index < 0 || index >= BOARD_SIZE) {
		throw new Error(`Board index must be an integer from 0 to ${BOARD_SIZE - 1}.`);
	}
	const space = BOARD[index];
	if (!space) throw new Error(`Missing board space ${index}.`);
	return space;
}

export function nextPosition(position: number, steps: number): number {
	getSpace(position);
	if (!Number.isInteger(steps) || steps < 0)
		throw new Error("Steps must be a non-negative integer.");
	return (position + steps) % BOARD_SIZE;
}

export function walkedPath(position: number, steps: number): readonly number[] {
	return Array.from({ length: steps }, (_, offset) => nextPosition(position, offset + 1));
}
