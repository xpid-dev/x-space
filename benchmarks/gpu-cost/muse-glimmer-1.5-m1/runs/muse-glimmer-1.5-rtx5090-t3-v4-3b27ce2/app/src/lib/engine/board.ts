import type { Space } from "./types";

/**
 * Canonical 28-space clockwise ring starting at Earth (0).
 * Each side: corner, 2 properties, Galaxy, Card, 2 properties, next corner.
 * Prices/rent tiers are plausible ascending M1 defaults; M2 refines economy.
 * Geometry (grid coordinates) is a view-layer concern — see board/geometry.ts.
 */
export const BOARD: readonly Space[] = [
	{ kind: "corner", index: 0, name: "Earth", corner: "earth" },
	{
		kind: "property",
		index: 1,
		name: "Mercury",
		group: "inner-rock",
		price: 60,
		rent: [8, 24, 60, 150],
	},
	{
		kind: "property",
		index: 2,
		name: "Venus",
		group: "inner-rock",
		price: 80,
		rent: [10, 30, 75, 180],
	},
	{ kind: "galaxy", index: 3, name: "Andromeda", price: 200, rent: [0, 50, 150, 300] },
	{ kind: "card", index: 4, name: "Cosmic Anomaly", deck: "anomaly" },
	{
		kind: "property",
		index: 5,
		name: "Mars",
		group: "red-frontier",
		price: 100,
		rent: [12, 36, 90, 220],
	},
	{
		kind: "property",
		index: 6,
		name: "Phobos",
		group: "red-frontier",
		price: 120,
		rent: [14, 42, 105, 260],
	},
	{ kind: "corner", index: 7, name: "Wormhole Alpha", corner: "wormhole-alpha" },
	{
		kind: "property",
		index: 8,
		name: "Ceres",
		group: "asteroid-belt",
		price: 140,
		rent: [16, 48, 120, 300],
	},
	{
		kind: "property",
		index: 9,
		name: "Vesta",
		group: "asteroid-belt",
		price: 160,
		rent: [18, 54, 135, 340],
	},
	{ kind: "galaxy", index: 10, name: "Whirlpool", price: 200, rent: [0, 50, 150, 300] },
	{ kind: "card", index: 11, name: "Subspace Transmission", deck: "subspace" },
	{
		kind: "property",
		index: 12,
		name: "Jupiter",
		group: "jovian-system",
		price: 180,
		rent: [20, 60, 150, 380],
	},
	{
		kind: "property",
		index: 13,
		name: "Europa",
		group: "jovian-system",
		price: 200,
		rent: [22, 66, 165, 420],
	},
	{ kind: "corner", index: 14, name: "Black Hole", corner: "black-hole" },
	{
		kind: "property",
		index: 15,
		name: "Saturn",
		group: "ringed-sector",
		price: 220,
		rent: [24, 72, 180, 460],
	},
	{
		kind: "property",
		index: 16,
		name: "Titan",
		group: "ringed-sector",
		price: 240,
		rent: [26, 78, 195, 500],
	},
	{ kind: "galaxy", index: 17, name: "Sombrero", price: 200, rent: [0, 50, 150, 300] },
	{ kind: "card", index: 18, name: "Cosmic Anomaly", deck: "anomaly" },
	{
		kind: "property",
		index: 19,
		name: "Uranus",
		group: "ice-giants",
		price: 260,
		rent: [28, 84, 210, 540],
	},
	{
		kind: "property",
		index: 20,
		name: "Neptune",
		group: "ice-giants",
		price: 280,
		rent: [30, 90, 225, 580],
	},
	{ kind: "corner", index: 21, name: "Wormhole Beta", corner: "wormhole-beta" },
	{
		kind: "property",
		index: 22,
		name: "Pluto",
		group: "kuiper-edge",
		price: 300,
		rent: [32, 96, 240, 620],
	},
	{
		kind: "property",
		index: 23,
		name: "Eris",
		group: "kuiper-edge",
		price: 320,
		rent: [34, 102, 255, 660],
	},
	{ kind: "galaxy", index: 24, name: "Triangulum", price: 200, rent: [0, 50, 150, 300] },
	{ kind: "card", index: 25, name: "Subspace Transmission", deck: "subspace" },
	{
		kind: "property",
		index: 26,
		name: "Orbital Gateway",
		group: "home-orbit",
		price: 350,
		rent: [36, 108, 270, 700],
	},
	{
		kind: "property",
		index: 27,
		name: "The Moon",
		group: "home-orbit",
		price: 400,
		rent: [40, 120, 300, 800],
	},
];

export const BOARD_SIZE = 28;
export const EARTH_INDEX = 0;
export const WORMHOLE_ALPHA_INDEX = 7;
export const BLACK_HOLE_INDEX = 14;
export const WORMHOLE_BETA_INDEX = 21;
export const EARTH_GRANT = 200;
export const BLACK_HOLE_ESCAPE_COST = 50;
export const STARTING_CREDITS = 1500;
