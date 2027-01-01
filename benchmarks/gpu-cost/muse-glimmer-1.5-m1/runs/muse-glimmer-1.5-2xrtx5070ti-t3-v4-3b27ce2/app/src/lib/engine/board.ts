import type { Space } from "./types.js";

function property(
	index: number,
	id: string,
	name: string,
	sector: string,
	sectorColor: string,
	price: number,
	rent: [number, number, number, number],
	starbaseRent: number,
): Space {
	return { kind: "property", index, id, name, sector, sectorColor, price, rent, starbaseRent };
}

function galaxy(index: number, id: string, name: string): Space {
	return { kind: "galaxy", index, id, name, rentByGalaxyCount: [40, 80, 120, 200] };
}

function card(index: number, id: string, name: string, deck: "anomaly" | "subspace"): Space {
	return { kind: deck, index, id, name, deck };
}

/** The 28-space clockwise ring. Geometry is a view-layer concern; indices are canonical. */
export const BOARD: Space[] = [
	{ kind: "corner", index: 0, id: "earth", name: "Earth", cornerId: "earth" },
	property(1, "mercury", "Mercury", "Inner Rock", "--sector-inner-rock", 60, [6, 18, 40, 90], 160),
	property(2, "venus", "Venus", "Inner Rock", "--sector-inner-rock", 60, [6, 18, 40, 90], 160),
	galaxy(3, "andromeda", "Andromeda"),
	card(4, "anomaly-1", "Cosmic Anomaly", "anomaly"),
	property(5, "mars", "Mars", "Red Frontier", "--sector-red-frontier", 100, [10, 30, 65, 130], 200),
	property(
		6,
		"phobos",
		"Phobos",
		"Red Frontier",
		"--sector-red-frontier",
		100,
		[10, 30, 65, 130],
		200,
	),
	{
		kind: "corner",
		index: 7,
		id: "wormhole-alpha",
		name: "Wormhole Alpha",
		cornerId: "wormhole-alpha",
	},
	property(
		8,
		"ceres",
		"Ceres",
		"Asteroid Belt",
		"--sector-asteroid-belt",
		140,
		[14, 42, 90, 175],
		260,
	),
	property(
		9,
		"vesta",
		"Vesta",
		"Asteroid Belt",
		"--sector-asteroid-belt",
		140,
		[14, 42, 90, 175],
		260,
	),
	galaxy(10, "whirlpool", "Whirlpool"),
	card(11, "subspace-1", "Subspace Transmission", "subspace"),
	property(
		12,
		"jupiter",
		"Jupiter",
		"Jovian System",
		"--sector-jovian-system",
		180,
		[18, 54, 115, 225],
		320,
	),
	property(
		13,
		"europa",
		"Europa",
		"Jovian System",
		"--sector-jovian-system",
		180,
		[18, 54, 115, 225],
		320,
	),
	{ kind: "corner", index: 14, id: "black-hole", name: "Black Hole", cornerId: "black-hole" },
	property(
		15,
		"saturn",
		"Saturn",
		"Ringed Sector",
		"--sector-ringed-sector",
		220,
		[22, 66, 140, 275],
		380,
	),
	property(
		16,
		"titan",
		"Titan",
		"Ringed Sector",
		"--sector-ringed-sector",
		220,
		[22, 66, 140, 275],
		380,
	),
	galaxy(17, "sombrero", "Sombrero"),
	card(18, "anomaly-2", "Cosmic Anomaly", "anomaly"),
	property(
		19,
		"uranus",
		"Uranus",
		"Ice Giants",
		"--sector-ice-giants",
		260,
		[26, 78, 165, 325],
		440,
	),
	property(
		20,
		"neptune",
		"Neptune",
		"Ice Giants",
		"--sector-ice-giants",
		260,
		[26, 78, 165, 325],
		440,
	),
	{
		kind: "corner",
		index: 21,
		id: "wormhole-beta",
		name: "Wormhole Beta",
		cornerId: "wormhole-beta",
	},
	property(
		22,
		"pluto",
		"Pluto",
		"Kuiper Edge",
		"--sector-kuiper-edge",
		300,
		[30, 90, 190, 375],
		500,
	),
	property(23, "eris", "Eris", "Kuiper Edge", "--sector-kuiper-edge", 300, [30, 90, 190, 375], 500),
	galaxy(24, "triangulum", "Triangulum"),
	card(25, "subspace-2", "Subspace Transmission", "subspace"),
	property(
		26,
		"orbital-gateway",
		"Orbital Gateway",
		"Home Orbit",
		"--sector-home-orbit",
		340,
		[34, 102, 215, 425],
		560,
	),
	property(
		27,
		"the-moon",
		"The Moon",
		"Home Orbit",
		"--sector-home-orbit",
		400,
		[40, 120, 260, 500],
		640,
	),
];

export function spaceAt(index: number): Space {
	return BOARD[((index % BOARD.length) + BOARD.length) % BOARD.length] as Space;
}
