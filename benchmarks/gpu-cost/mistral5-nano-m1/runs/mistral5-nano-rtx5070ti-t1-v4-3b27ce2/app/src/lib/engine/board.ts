import type { CardSpace, CornerSpace, GalaxySpace, PropertySpace, Space } from "./types";
import { BOARD_SIZE } from "./types";

const property = (
	index: number,
	name: string,
	sector: PropertySpace["sector"],
	color: string,
	price: number,
	rents: PropertySpace["rents"],
): PropertySpace => ({ index, name, kind: "property", sector, color, price, rents });

const galaxy = (
	index: number,
	name: string,
	color: string,
	price: number,
	rents: GalaxySpace["rents"],
): GalaxySpace => ({ index, name, kind: "galaxy", color, price, rents });

const card = (index: number, name: string, deck: CardSpace["deck"], color: string): CardSpace => ({
	index,
	name,
	kind: "card",
	deck,
	color,
});

const corner = (
	index: number,
	name: string,
	corner: CornerSpace["corner"],
	color: string,
): CornerSpace => ({ index, name, kind: "corner", corner, color });

/**
 * Canonical clockwise ring. Rendered grid coordinates deliberately do not live here.
 * The four corner indices are part of the rules, not a layout choice.
 */
export const BOARD: readonly Space[] = [
	corner(0, "Earth", "earth", "#4fe3a5"),
	property(1, "Mercury", "inner-rock", "#d97a4a", 60, [2, 10, 30, 90, 160]),
	property(2, "Venus", "inner-rock", "#d97a4a", 60, [4, 20, 60, 180, 320]),
	galaxy(3, "Andromeda", "#58b8ff", 200, [25, 50, 100, 200]),
	card(4, "Cosmic Anomaly", "anomaly", "#ff7a59"),
	property(5, "Mars", "red-frontier", "#e8534a", 100, [6, 30, 90, 270, 400]),
	property(6, "Phobos", "red-frontier", "#e8534a", 100, [8, 40, 100, 300, 450]),
	corner(7, "Wormhole Alpha", "wormhole-alpha", "#8f7bff"),
	property(8, "Ceres", "asteroid-belt", "#d6a447", 120, [8, 40, 100, 300, 450]),
	property(9, "Vesta", "asteroid-belt", "#d6a447", 120, [10, 50, 120, 350, 500]),
	galaxy(10, "Whirlpool", "#58b8ff", 200, [25, 50, 100, 200]),
	card(11, "Subspace Transmission", "transmission", "#4be1ff"),
	property(12, "Jupiter", "jovian-system", "#f29a4b", 140, [10, 50, 120, 350, 500]),
	property(13, "Europa", "jovian-system", "#f29a4b", 140, [12, 60, 140, 400, 550]),
	corner(14, "Black Hole", "black-hole", "#ff5c77"),
	property(15, "Saturn", "ringed-sector", "#3ec9a7", 160, [12, 60, 140, 400, 550]),
	property(16, "Titan", "ringed-sector", "#3ec9a7", 160, [14, 70, 160, 450, 600]),
	galaxy(17, "Sombrero", "#58b8ff", 200, [25, 50, 100, 200]),
	card(18, "Cosmic Anomaly", "anomaly", "#ff7a59"),
	property(19, "Uranus", "ice-giants", "#3cc8f2", 180, [14, 70, 160, 450, 600]),
	property(20, "Neptune", "ice-giants", "#3cc8f2", 180, [16, 80, 180, 500, 650]),
	corner(21, "Wormhole Beta", "wormhole-beta", "#8f7bff"),
	property(22, "Pluto", "kuiper-edge", "#6f86ff", 200, [16, 80, 180, 500, 650]),
	property(23, "Eris", "kuiper-edge", "#6f86ff", 200, [18, 90, 200, 550, 700]),
	galaxy(24, "Triangulum", "#58b8ff", 200, [25, 50, 100, 200]),
	card(25, "Subspace Transmission", "transmission", "#4be1ff"),
	property(26, "Orbital Gateway", "home-orbit", "#c59bff", 220, [18, 90, 200, 550, 700]),
	property(27, "The Moon", "home-orbit", "#c59bff", 220, [20, 100, 220, 600, 750]),
];

export const SPACES = BOARD;
export const SPACE_COUNT = BOARD_SIZE;
export const CORNER_INDICES = [0, 7, 14, 21] as const;

export function getSpace(index: number): Space {
	if (!Number.isInteger(index) || index < 0 || index >= BOARD_SIZE) {
		throw new RangeError(`Unknown orbital sector: ${index}`);
	}
	const space = BOARD[index];
	if (!space) throw new RangeError(`Missing orbital sector: ${index}`);
	return space;
}
