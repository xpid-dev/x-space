import {
	BOARD_SIZE,
	type CardSpace,
	type CornerSpace,
	type GalaxySpace,
	type PlanetSector,
	type PropertySpace,
	type RentSchedule,
	type Space,
	WARP_DISTANCE,
} from "./types";

function property(
	index: number,
	name: string,
	sector: PlanetSector,
	price: number,
	rents: RentSchedule,
): PropertySpace {
	return { index, name, sector, kind: "property", price, rents };
}

function galaxy(index: number, name: string, price: number, rents: RentSchedule): GalaxySpace {
	return { index, name, sector: "galaxy", kind: "galaxy", price, rents };
}

function card(index: number, name: string, deck: CardSpace["deck"]): CardSpace {
	return {
		index,
		name,
		sector: deck === "anomaly" ? "anomaly" : "subspace",
		kind: "card",
		deck,
		price: 0,
		rents: [],
	};
}

function corner(index: number, name: string, corner: CornerSpace["corner"]): CornerSpace {
	const sector = corner === "earth" ? "earth" : corner === "black-hole" ? "black-hole" : "wormhole";
	return { index, name, sector, kind: "corner", corner, price: 0, rents: [] };
}

/** Canonical clockwise ring order. Grid coordinates deliberately live in the view layer. */
export const BOARD: readonly Space[] = Object.freeze([
	corner(0, "Earth", "earth"),
	property(1, "Mercury", "inner-rock", 120, [8, 16, 24, 32, 48]),
	property(2, "Venus", "inner-rock", 140, [10, 20, 30, 40, 60]),
	galaxy(3, "Andromeda", 300, [40, 80, 120, 160, 240]),
	card(4, "Cosmic Anomaly", "anomaly"),
	property(5, "Mars", "red-frontier", 160, [12, 24, 36, 48, 72]),
	property(6, "Phobos", "red-frontier", 180, [14, 28, 42, 56, 84]),
	corner(7, "Wormhole Alpha", "alpha"),
	property(8, "Ceres", "asteroid-belt", 200, [16, 32, 48, 64, 96]),
	property(9, "Vesta", "asteroid-belt", 220, [18, 36, 54, 72, 108]),
	galaxy(10, "Whirlpool", 320, [44, 88, 132, 176, 264]),
	card(11, "Subspace Transmission", "transmission"),
	property(12, "Jupiter", "jovian-system", 240, [20, 40, 60, 80, 120]),
	property(13, "Europa", "jovian-system", 260, [22, 44, 66, 88, 132]),
	corner(14, "Black Hole", "black-hole"),
	property(15, "Saturn", "ringed-sector", 280, [24, 48, 72, 96, 144]),
	property(16, "Titan", "ringed-sector", 300, [26, 52, 78, 104, 156]),
	galaxy(17, "Sombrero", 340, [48, 96, 144, 192, 288]),
	card(18, "Cosmic Anomaly", "anomaly"),
	property(19, "Uranus", "ice-giants", 320, [28, 56, 84, 112, 168]),
	property(20, "Neptune", "ice-giants", 340, [30, 60, 90, 120, 180]),
	corner(21, "Wormhole Beta", "beta"),
	property(22, "Pluto", "kuiper-edge", 360, [32, 64, 96, 128, 192]),
	property(23, "Eris", "kuiper-edge", 380, [34, 68, 102, 136, 204]),
	galaxy(24, "Triangulum", 360, [52, 104, 156, 208, 312]),
	card(25, "Subspace Transmission", "transmission"),
	property(26, "Orbital Gateway", "home-orbit", 400, [40, 80, 120, 160, 240]),
	property(27, "The Moon", "home-orbit", 420, [44, 88, 132, 176, 264]),
]);

export function isBoardIndex(index: number): boolean {
	return Number.isInteger(index) && index >= 0 && index < BOARD_SIZE;
}

export function getSpace(index: number): Space {
	if (!isBoardIndex(index)) {
		throw new RangeError(`Board index must be an integer from 0 to ${BOARD_SIZE - 1}.`);
	}
	const space = BOARD[index];
	if (!space) {
		throw new RangeError(`Board entry ${index} is missing.`);
	}
	return space;
}

/** The paired sector reached by either wormhole, without chaining another warp. */
export function getWarpDestination(index: number): number {
	if (!isBoardIndex(index)) {
		throw new RangeError(`Board index must be an integer from 0 to ${BOARD_SIZE - 1}.`);
	}
	return (index + WARP_DISTANCE) % BOARD_SIZE;
}

/** Ordinary ring steps traversed by a wormhole, including its paired destination. */
export function getWarpPath(index: number): readonly number[] {
	if (!isBoardIndex(index)) {
		throw new RangeError(`Board index must be an integer from 0 to ${BOARD_SIZE - 1}.`);
	}
	return Array.from({ length: WARP_DISTANCE }, (_, step) => (index + step + 1) % BOARD_SIZE);
}
