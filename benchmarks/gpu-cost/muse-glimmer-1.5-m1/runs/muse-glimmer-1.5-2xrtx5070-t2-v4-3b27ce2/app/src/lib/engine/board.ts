import type { PropertySpace, Space } from "./types.js";

export const BOARD_SIZE = 28;
export const EARTH_INDEX = 0;
export const WORMHOLE_ALPHA_INDEX = 7;
export const BLACK_HOLE_INDEX = 14;
export const WORMHOLE_BETA_INDEX = 21;
export const WORMHOLE_DISTANCE = 14;

export const STARTING_CREDITS = 1500;
export const EARTH_GRANT = 200;
export const BLACK_HOLE_ESCAPE_COST = 50;
export const BLACK_HOLE_AUTO_PAY_ATTEMPTS = 3;

function property(
	index: number,
	name: string,
	groupId: string,
	groupName: string,
	sectorVar: string,
	price: number,
	baseRent: number,
): PropertySpace {
	return {
		kind: "property",
		index,
		name,
		groupId,
		groupName,
		sectorVar,
		price,
		baseRent,
		rentTiers: [baseRent, baseRent * 2, baseRent * 3, baseRent * 5],
	};
}

function galaxy(index: number, name: string, price: number, baseRent: number): Space {
	return {
		kind: "galaxy",
		index,
		name,
		price,
		baseRent,
		rentTiers: [baseRent, baseRent * 2, baseRent * 3, baseRent * 5],
	};
}

export const BOARD: readonly Space[] = [
	{ kind: "corner", index: 0, name: "Earth", corner: "earth" },
	property(1, "Mercury", "inner-rock", "Inner Rock", "--sector-inner-rock", 60, 6),
	property(2, "Venus", "inner-rock", "Inner Rock", "--sector-inner-rock", 80, 10),
	galaxy(3, "Andromeda", 200, 25),
	{ kind: "card", index: 4, name: "Cosmic Anomaly", deck: "anomaly" },
	property(5, "Mars", "red-frontier", "Red Frontier", "--sector-red-frontier", 120, 18),
	property(6, "Phobos", "red-frontier", "Red Frontier", "--sector-red-frontier", 140, 22),
	{ kind: "corner", index: 7, name: "Wormhole Alpha", corner: "wormhole-alpha" },
	property(8, "Ceres", "asteroid-belt", "Asteroid Belt", "--sector-asteroid-belt", 180, 26),
	property(9, "Vesta", "asteroid-belt", "Asteroid Belt", "--sector-asteroid-belt", 200, 30),
	galaxy(10, "Whirlpool", 240, 32),
	{ kind: "card", index: 11, name: "Subspace Transmission", deck: "subspace" },
	property(12, "Jupiter", "jovian-system", "Jovian System", "--sector-jovian-system", 260, 38),
	property(13, "Europa", "jovian-system", "Jovian System", "--sector-jovian-system", 280, 42),
	{ kind: "corner", index: 14, name: "Black Hole", corner: "black-hole" },
	property(15, "Saturn", "ringed-sector", "Ringed Sector", "--sector-ringed-sector", 320, 48),
	property(16, "Titan", "ringed-sector", "Ringed Sector", "--sector-ringed-sector", 340, 52),
	galaxy(17, "Sombrero", 300, 40),
	{ kind: "card", index: 18, name: "Cosmic Anomaly", deck: "anomaly" },
	property(19, "Uranus", "ice-giants", "Ice Giants", "--sector-ice-giants", 380, 58),
	property(20, "Neptune", "ice-giants", "Ice Giants", "--sector-ice-giants", 400, 62),
	{ kind: "corner", index: 21, name: "Wormhole Beta", corner: "wormhole-beta" },
	property(22, "Pluto", "kuiper-edge", "Kuiper Edge", "--sector-kuiper-edge", 420, 68),
	property(23, "Eris", "kuiper-edge", "Kuiper Edge", "--sector-kuiper-edge", 440, 72),
	galaxy(24, "Triangulum", 360, 46),
	{ kind: "card", index: 25, name: "Subspace Transmission", deck: "subspace" },
	property(26, "Orbital Gateway", "home-orbit", "Home Orbit", "--sector-home-orbit", 460, 78),
	property(27, "The Moon", "home-orbit", "Home Orbit", "--sector-home-orbit", 500, 90),
];
