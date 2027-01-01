import type { Space } from "./types";

/**
 * The 28-space ring, clockwise from Earth. Corners are fixed at every 7
 * steps: 0 Earth, 7 Wormhole Alpha, 14 Black Hole, 21 Wormhole Beta.
 * Each side follows the rhythm: 2 properties → Galaxy → Card → 2 properties.
 * Card decks: 4 & 18 Cosmic Anomaly, 11 & 25 Subspace Transmission.
 * Prices are non-decreasing within each pair; rent tiers are
 * `[base, +1 Outpost, +2 Outposts, +3 Outposts, Starbase]` and strictly
 * increasing. Geometry-agnostic: no grid coordinates here.
 */
export const BOARD: readonly Space[] = [
	{ kind: "corner", name: "Earth", corner: "earth" }, // 0
	{ kind: "property", name: "Mercury", group: "inner-rock", price: 60, rent: [8, 20, 40, 80, 150] }, // 1
	{ kind: "property", name: "Venus", group: "inner-rock", price: 60, rent: [8, 20, 40, 80, 150] }, // 2
	{ kind: "galaxy", name: "Andromeda" }, // 3
	{ kind: "card", name: "Cosmic Anomaly", deck: "anomaly" }, // 4
	{
		kind: "property",
		name: "Mars",
		group: "red-frontier",
		price: 100,
		rent: [12, 35, 70, 120, 220],
	}, // 5
	{
		kind: "property",
		name: "Phobos",
		group: "red-frontier",
		price: 100,
		rent: [12, 35, 70, 120, 220],
	}, // 6
	{ kind: "corner", name: "Wormhole Alpha", corner: "wormhole-alpha" }, // 7
	{
		kind: "property",
		name: "Ceres",
		group: "asteroid-belt",
		price: 140,
		rent: [16, 50, 100, 170, 300],
	}, // 8
	{
		kind: "property",
		name: "Vesta",
		group: "asteroid-belt",
		price: 140,
		rent: [16, 50, 100, 170, 300],
	}, // 9
	{ kind: "galaxy", name: "Whirlpool" }, // 10
	{ kind: "card", name: "Subspace Transmission", deck: "subspace" }, // 11
	{
		kind: "property",
		name: "Jupiter",
		group: "jovian-system",
		price: 180,
		rent: [20, 60, 130, 220, 380],
	}, // 12
	{
		kind: "property",
		name: "Europa",
		group: "jovian-system",
		price: 200,
		rent: [24, 70, 150, 260, 440],
	}, // 13
	{ kind: "corner", name: "Black Hole", corner: "black-hole" }, // 14
	{
		kind: "property",
		name: "Saturn",
		group: "ringed-sector",
		price: 220,
		rent: [28, 80, 170, 300, 500],
	}, // 15
	{
		kind: "property",
		name: "Titan",
		group: "ringed-sector",
		price: 240,
		rent: [32, 90, 190, 340, 560],
	}, // 16
	{ kind: "galaxy", name: "Sombrero" }, // 17
	{ kind: "card", name: "Cosmic Anomaly", deck: "anomaly" }, // 18
	{
		kind: "property",
		name: "Uranus",
		group: "ice-giants",
		price: 260,
		rent: [36, 100, 210, 380, 620],
	}, // 19
	{
		kind: "property",
		name: "Neptune",
		group: "ice-giants",
		price: 280,
		rent: [40, 110, 230, 420, 680],
	}, // 20
	{ kind: "corner", name: "Wormhole Beta", corner: "wormhole-beta" }, // 21
	{
		kind: "property",
		name: "Pluto",
		group: "kuiper-edge",
		price: 300,
		rent: [44, 120, 250, 450, 740],
	}, // 22
	{
		kind: "property",
		name: "Eris",
		group: "kuiper-edge",
		price: 320,
		rent: [48, 130, 270, 490, 800],
	}, // 23
	{ kind: "galaxy", name: "Triangulum" }, // 24
	{ kind: "card", name: "Subspace Transmission", deck: "subspace" }, // 25
	{
		kind: "property",
		name: "Orbital Gateway",
		group: "home-orbit",
		price: 350,
		rent: [52, 140, 300, 550, 900],
	}, // 26
	{
		kind: "property",
		name: "The Moon",
		group: "home-orbit",
		price: 400,
		rent: [60, 160, 340, 620, 1000],
	}, // 27
];

export const BOARD_SIZE = 28;
export const EARTH_INDEX = 0;
export const WORMHOLE_ALPHA_INDEX = 7;
export const BLACK_HOLE_INDEX = 14;
export const WORMHOLE_BETA_INDEX = 21;

export function spaceAt(index: number): Space {
	const space = BOARD[((index % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE];
	if (!space) throw new RangeError(`Space index out of range: ${index}`);
	return space;
}
