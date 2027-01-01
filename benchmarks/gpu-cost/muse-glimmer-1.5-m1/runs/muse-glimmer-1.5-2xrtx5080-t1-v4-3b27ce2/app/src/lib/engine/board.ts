import type { Space } from "./types";

export const BOARD_SIZE = 28;
export const EARTH_INDEX = 0;
export const WORMHOLE_ALPHA_INDEX = 7;
export const BLACK_HOLE_INDEX = 14;
export const WORMHOLE_BETA_INDEX = 21;

/**
 * Canonical 28-space ring, clockwise from Earth (0). Rhythm per side:
 * 2-property pair -> Galaxy -> Card -> 2-property pair. Corners at 0/7/14/21.
 * Geometry-agnostic: rendered grid coordinates live in the view layer.
 */
export const SPACES: readonly Space[] = [
	{ kind: "corner", index: 0, id: "earth", name: "Earth", corner: "earth" },
	{
		kind: "property",
		index: 1,
		id: "mercury",
		name: "Mercury",
		sector: "inner-rock",
		price: 60,
		rentTiers: [8, 16, 30, 50, 90, 160],
	},
	{
		kind: "property",
		index: 2,
		id: "venus",
		name: "Venus",
		sector: "inner-rock",
		price: 80,
		rentTiers: [10, 20, 40, 70, 110, 200],
	},
	{
		kind: "galaxy",
		index: 3,
		id: "andromeda",
		name: "Andromeda",
		rentTiers: [25, 50, 100, 200, 300, 450],
	},
	{ kind: "card", index: 4, id: "cosmic-anomaly-1", name: "Cosmic Anomaly", deck: "anomaly" },
	{
		kind: "property",
		index: 5,
		id: "mars",
		name: "Mars",
		sector: "red-frontier",
		price: 100,
		rentTiers: [12, 24, 50, 85, 130, 240],
	},
	{
		kind: "property",
		index: 6,
		id: "phobos",
		name: "Phobos",
		sector: "red-frontier",
		price: 120,
		rentTiers: [14, 28, 60, 100, 150, 280],
	},
	{
		kind: "corner",
		index: 7,
		id: "wormhole-alpha",
		name: "Wormhole Alpha",
		corner: "wormhole-alpha",
	},
	{
		kind: "property",
		index: 8,
		id: "ceres",
		name: "Ceres",
		sector: "asteroid-belt",
		price: 140,
		rentTiers: [16, 32, 70, 115, 170, 320],
	},
	{
		kind: "property",
		index: 9,
		id: "vesta",
		name: "Vesta",
		sector: "asteroid-belt",
		price: 160,
		rentTiers: [18, 36, 80, 130, 190, 360],
	},
	{
		kind: "galaxy",
		index: 10,
		id: "whirlpool",
		name: "Whirlpool",
		rentTiers: [25, 50, 100, 200, 300, 450],
	},
	{ kind: "card", index: 11, id: "subspace-1", name: "Subspace Transmission", deck: "subspace" },
	{
		kind: "property",
		index: 12,
		id: "jupiter",
		name: "Jupiter",
		sector: "jovian-system",
		price: 180,
		rentTiers: [20, 40, 90, 145, 210, 400],
	},
	{
		kind: "property",
		index: 13,
		id: "europa",
		name: "Europa",
		sector: "jovian-system",
		price: 200,
		rentTiers: [22, 44, 100, 160, 230, 440],
	},
	{ kind: "corner", index: 14, id: "black-hole", name: "Black Hole", corner: "black-hole" },
	{
		kind: "property",
		index: 15,
		id: "saturn",
		name: "Saturn",
		sector: "ringed-sector",
		price: 220,
		rentTiers: [24, 48, 110, 175, 250, 480],
	},
	{
		kind: "property",
		index: 16,
		id: "titan",
		name: "Titan",
		sector: "ringed-sector",
		price: 240,
		rentTiers: [26, 52, 120, 190, 270, 520],
	},
	{
		kind: "galaxy",
		index: 17,
		id: "sombrero",
		name: "Sombrero",
		rentTiers: [25, 50, 100, 200, 300, 450],
	},
	{ kind: "card", index: 18, id: "cosmic-anomaly-2", name: "Cosmic Anomaly", deck: "anomaly" },
	{
		kind: "property",
		index: 19,
		id: "uranus",
		name: "Uranus",
		sector: "ice-giants",
		price: 260,
		rentTiers: [28, 56, 130, 205, 290, 560],
	},
	{
		kind: "property",
		index: 20,
		id: "neptune",
		name: "Neptune",
		sector: "ice-giants",
		price: 280,
		rentTiers: [30, 60, 140, 220, 310, 600],
	},
	{
		kind: "corner",
		index: 21,
		id: "wormhole-beta",
		name: "Wormhole Beta",
		corner: "wormhole-beta",
	},
	{
		kind: "property",
		index: 22,
		id: "pluto",
		name: "Pluto",
		sector: "kuiper-edge",
		price: 300,
		rentTiers: [32, 64, 150, 235, 330, 640],
	},
	{
		kind: "property",
		index: 23,
		id: "eris",
		name: "Eris",
		sector: "kuiper-edge",
		price: 320,
		rentTiers: [34, 68, 160, 250, 350, 680],
	},
	{
		kind: "galaxy",
		index: 24,
		id: "triangulum",
		name: "Triangulum",
		rentTiers: [25, 50, 100, 200, 300, 450],
	},
	{ kind: "card", index: 25, id: "subspace-2", name: "Subspace Transmission", deck: "subspace" },
	{
		kind: "property",
		index: 26,
		id: "orbital-gateway",
		name: "Orbital Gateway",
		sector: "home-orbit",
		price: 400,
		rentTiers: [40, 80, 180, 280, 400, 800],
	},
	{
		kind: "property",
		index: 27,
		id: "the-moon",
		name: "The Moon",
		sector: "home-orbit",
		price: 500,
		rentTiers: [50, 100, 220, 340, 480, 960],
	},
];

export function getSpace(index: number): Space {
	const wrapped = ((index % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
	return SPACES[wrapped] as Space;
}

export function isWormholeIndex(index: number): boolean {
	return index === WORMHOLE_ALPHA_INDEX || index === WORMHOLE_BETA_INDEX;
}
