import type { SectorGroup, Space, SpaceKind } from "./types";

const prop = (
	name: string,
	group: SectorGroup,
	price: number,
	rentTiers: readonly [number, number, number, number],
): { name: string; kind: SpaceKind } => ({
	name,
	kind: { type: "property", group, price, rentTiers },
});

const galaxy = (name: string, price: number, baseRent: number) => ({
	name,
	kind: { type: "galaxy" as const, price, baseRent },
});

const card = (name: string, deck: "anomaly" | "subspace") => ({
	name,
	kind: { type: "card" as const, deck },
});

const corner = (name: string, id: "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta") => ({
	name,
	kind: { type: "corner" as const, corner: id },
});

/**
 * Canonical clockwise ring, indices 0-27. Corners: 0 Earth, 7 Wormhole Alpha,
 * 14 Black Hole, 21 Wormhole Beta. 27 The Moon is a Home Orbit property.
 * Each side: 2 properties -> galaxy -> card -> 2 properties.
 * Prices/rent tiers are documented M1 defaults (no spec values exist).
 */
export const BOARD: readonly Space[] = [
	{ index: 0, ...corner("Earth", "earth") },
	{ index: 1, ...prop("Mercury", "inner-rock", 60, [8, 20, 45, 90]) },
	{ index: 2, ...prop("Venus", "inner-rock", 80, [10, 25, 55, 110]) },
	{ index: 3, ...galaxy("Andromeda", 200, 50) },
	{ index: 4, ...card("Cosmic Anomaly", "anomaly") },
	{ index: 5, ...prop("Mars", "red-frontier", 100, [12, 30, 65, 130]) },
	{ index: 6, ...prop("Phobos", "red-frontier", 120, [14, 35, 75, 150]) },
	{ index: 7, ...corner("Wormhole Alpha", "wormhole-alpha") },
	{ index: 8, ...prop("Ceres", "asteroid-belt", 140, [16, 40, 85, 170]) },
	{ index: 9, ...prop("Vesta", "asteroid-belt", 160, [18, 45, 95, 190]) },
	{ index: 10, ...galaxy("Whirlpool", 240, 60) },
	{ index: 11, ...card("Subspace Transmission", "subspace") },
	{ index: 12, ...prop("Jupiter", "jovian-system", 180, [20, 50, 105, 210]) },
	{ index: 13, ...prop("Europa", "jovian-system", 200, [22, 55, 115, 230]) },
	{ index: 14, ...corner("Black Hole", "black-hole") },
	{ index: 15, ...prop("Saturn", "ringed-sector", 220, [24, 60, 125, 250]) },
	{ index: 16, ...prop("Titan", "ringed-sector", 240, [26, 65, 135, 270]) },
	{ index: 17, ...galaxy("Sombrero", 280, 70) },
	{ index: 18, ...card("Cosmic Anomaly", "anomaly") },
	{ index: 19, ...prop("Uranus", "ice-giants", 260, [28, 70, 145, 290]) },
	{ index: 20, ...prop("Neptune", "ice-giants", 280, [30, 75, 155, 310]) },
	{ index: 21, ...corner("Wormhole Beta", "wormhole-beta") },
	{ index: 22, ...prop("Pluto", "kuiper-edge", 300, [32, 80, 165, 330]) },
	{ index: 23, ...prop("Eris", "kuiper-edge", 320, [34, 85, 175, 350]) },
	{ index: 24, ...galaxy("Triangulum", 320, 80) },
	{ index: 25, ...card("Subspace Transmission", "subspace") },
	{ index: 26, ...prop("Orbital Gateway", "home-orbit", 340, [36, 90, 185, 370]) },
	{ index: 27, ...prop("The Moon", "home-orbit", 400, [40, 100, 200, 400]) },
];

/** Lookup by ring index; any integer wraps modulo 28 (negatives included). */
export function spaceAt(index: number): Space {
	return BOARD[((index % BOARD.length) + BOARD.length) % BOARD.length] as Space;
}

export const BOARD_SIZE = BOARD.length;
export const EARTH_GRANT = 200;
export const ESCAPE_COST = 50;
export const STARTING_CREDITS = 1500;
export const MAX_BLACK_HOLE_TURNS = 3;
export const WORMHOLE_OFFSET = 14;
