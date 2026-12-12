import type { GalaxySpace, PropertyGroup, PropertySpace, Space } from "./types";

/** Total number of spaces in the orbital circuit. */
export const BOARD_SIZE = 28;
export const BOARD_EDGE = 8;

export const EARTH_INDEX = 0;
export const WORMHOLE_ALPHA_INDEX = 7;
export const BLACK_HOLE_INDEX = 14;
export const WORMHOLE_BETA_INDEX = 21;

export const EARTH_GRANT = 200;
export const WORMHOLE_WARP_DISTANCE = 14;
export const BLACK_HOLE_FUEL_COST = 50;
/** Failed escape rolls allowed before Mission Control auto-pays the fuel bill. */
export const BLACK_HOLE_MAX_TURNS = 3;

export interface PropertyGroupMeta {
	readonly id: PropertyGroup;
	readonly label: string;
}

export const PROPERTY_GROUPS: readonly PropertyGroupMeta[] = [
	{ id: "inner-rock", label: "Inner Rock" },
	{ id: "red-frontier", label: "Red Frontier" },
	{ id: "asteroid-belt", label: "Asteroid Belt" },
	{ id: "jovian-system", label: "Jovian System" },
	{ id: "ringed-sector", label: "Ringed Sector" },
	{ id: "ice-giants", label: "Ice Giants" },
	{ id: "kuiper-edge", label: "Kuiper Edge" },
	{ id: "home-orbit", label: "Home Orbit" },
];

const PROPERTY_GROUP_LABELS = Object.fromEntries(
	PROPERTY_GROUPS.map((group) => [group.id, group.label]),
) as Record<PropertyGroup, string>;

function property(
	index: number,
	name: string,
	row: number,
	col: number,
	group: PropertyGroup,
	price: number,
	upgradeCost: number,
	rentTiers: PropertySpace["rentTiers"],
	description: string,
): PropertySpace {
	return {
		index,
		name,
		kind: "property",
		row,
		col,
		group,
		price,
		upgradeCost,
		rentTiers,
		description,
	};
}

function galaxy(
	index: number,
	name: string,
	row: number,
	col: number,
	description: string,
): GalaxySpace {
	return {
		index,
		name,
		kind: "galaxy",
		row,
		col,
		price: 200,
		rentTiers: [25, 50, 100, 200],
		description,
	};
}

/**
 * The data-driven 28-space board. Index 0 sits at the bottom-right (Earth),
 * with play moving clockwise around the 8×8 perimeter.
 */
export const BOARD: readonly Space[] = [
	{
		index: 0,
		name: "Earth",
		kind: "corner",
		corner: "earth",
		row: 7,
		col: 7,
		reward: EARTH_GRANT,
		description: "Mission Grant: collect 200 CR when passing or landing.",
	},
	property(
		1,
		"Mercury",
		7,
		6,
		"inner-rock",
		60,
		50,
		[10, 30, 90, 160, 250],
		"Sun-scorched inner-world docking ring.",
	),
	property(
		2,
		"Venus",
		7,
		5,
		"inner-rock",
		80,
		50,
		[20, 40, 100, 180, 280],
		"Cloud-city refuelling lanes above a furnace world.",
	),
	galaxy(3, "Andromeda", 7, 4, "A distant spiral rich with trans-galactic traffic."),
	{
		index: 4,
		name: "Cosmic Anomaly",
		shortName: "Anomaly",
		kind: "card",
		deck: "cosmic-anomaly",
		row: 7,
		col: 3,
		description: "Draw a high-variance Cosmic Anomaly card.",
	},
	property(
		5,
		"Mars",
		7,
		2,
		"red-frontier",
		100,
		50,
		[20, 60, 140, 220, 320],
		"Red dust shipyards and the first frontier claim.",
	),
	property(
		6,
		"Phobos",
		7,
		1,
		"red-frontier",
		120,
		50,
		[30, 70, 160, 250, 360],
		"Anchored moon-fortress above the Martian yards.",
	),
	{
		index: 7,
		name: "Wormhole Alpha",
		kind: "corner",
		corner: "wormhole-alpha",
		row: 7,
		col: 0,
		warpTo: WORMHOLE_BETA_INDEX,
		description: "Warp 14 spaces forward to Wormhole Beta.",
	},
	property(
		8,
		"Ceres",
		6,
		0,
		"asteroid-belt",
		140,
		50,
		[40, 80, 180, 280, 400],
		"Largest waystation in the asteroid belt.",
	),
	property(
		9,
		"Vesta",
		5,
		0,
		"asteroid-belt",
		160,
		50,
		[50, 100, 220, 340, 480],
		"Deep-core mining platforms and ice caverns.",
	),
	galaxy(10, "Whirlpool", 4, 0, "A gravity-well crossroads with toll gates."),
	{
		index: 11,
		name: "Subspace Transmission",
		shortName: "Subspace",
		kind: "card",
		deck: "subspace-transmission",
		row: 3,
		col: 0,
		description: "Draw a Subspace Transmission card.",
	},
	property(
		12,
		"Jupiter",
		2,
		0,
		"jovian-system",
		180,
		50,
		[60, 120, 260, 400, 560],
		"Storm-band orbital habitats and gas refineries.",
	),
	property(
		13,
		"Europa",
		1,
		0,
		"jovian-system",
		200,
		50,
		[70, 140, 300, 460, 640],
		"Ice-shell research colonies under Jupiter's shadow.",
	),
	{
		index: 14,
		name: "Black Hole",
		kind: "corner",
		corner: "black-hole",
		row: 0,
		col: 0,
		description: "The Event Horizon. Roll doubles or pay 50 CR fuel to escape.",
	},
	property(
		15,
		"Saturn",
		0,
		1,
		"ringed-sector",
		220,
		50,
		[80, 160, 340, 520, 720],
		"Ring-rail freight corridors and luxury docks.",
	),
	property(
		16,
		"Titan",
		0,
		2,
		"ringed-sector",
		240,
		50,
		[90, 180, 380, 580, 800],
		"Hydrocarbon lakes turned into orbital propellant farms.",
	),
	galaxy(17, "Sombrero", 0, 3, "A bright-lensed hub of scientific traffic."),
	{
		index: 18,
		name: "Cosmic Anomaly",
		shortName: "Anomaly",
		kind: "card",
		deck: "cosmic-anomaly",
		row: 0,
		col: 4,
		description: "Draw a high-variance Cosmic Anomaly card.",
	},
	property(
		19,
		"Uranus",
		0,
		5,
		"ice-giants",
		260,
		50,
		[100, 200, 420, 640, 880],
		"Cold-side ice mining and long-range sensor arrays.",
	),
	property(
		20,
		"Neptune",
		0,
		6,
		"ice-giants",
		280,
		50,
		[110, 220, 460, 700, 960],
		"Supersonic winds power the outer-system relay.",
	),
	{
		index: 21,
		name: "Wormhole Beta",
		kind: "corner",
		corner: "wormhole-beta",
		row: 0,
		col: 7,
		warpTo: WORMHOLE_ALPHA_INDEX,
		description: "Warp 14 spaces forward to Wormhole Alpha, passing Earth.",
	},
	property(
		22,
		"Pluto",
		1,
		7,
		"kuiper-edge",
		300,
		50,
		[120, 240, 500, 760, 1040],
		"Frozen frontier port beyond the ice giants.",
	),
	property(
		23,
		"Eris",
		2,
		7,
		"kuiper-edge",
		320,
		50,
		[130, 260, 540, 820, 1120],
		"The farthest beacon before interstellar space.",
	),
	galaxy(24, "Triangulum", 3, 7, "The last jump gate on the homeward leg."),
	{
		index: 25,
		name: "Subspace Transmission",
		shortName: "Subspace",
		kind: "card",
		deck: "subspace-transmission",
		row: 4,
		col: 7,
		description: "Draw a Subspace Transmission card.",
	},
	property(
		26,
		"Orbital Gateway",
		5,
		7,
		"home-orbit",
		350,
		50,
		[150, 300, 620, 900, 1200],
		"Customs ring and approach control for Earth space.",
	),
	property(
		27,
		"The Moon",
		6,
		7,
		"home-orbit",
		400,
		50,
		[200, 400, 800, 1200, 1600],
		"Prime real estate overlooking the home world.",
	),
];

const BOARD_BY_INDEX: readonly Space[] = Array.from(
	{ length: BOARD_SIZE },
	(_, index) => BOARD[index] ?? boardLookupError(index),
);

function boardLookupError(index: number): never {
	throw new Error(`Board is missing space ${index}.`);
}

export function getSpace(index: number): Space {
	const normalized = ((index % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
	return BOARD_BY_INDEX[normalized] as Space;
}

export function getGroupLabel(group: PropertyGroup): string {
	return PROPERTY_GROUP_LABELS[group];
}

export function getPropertiesInGroup(group: PropertyGroup): readonly PropertySpace[] {
	return BOARD.filter(
		(space): space is PropertySpace => space.kind === "property" && space.group === group,
	);
}

/** True when both properties in a color pair share a single owner. */
export function isColorPair(group: PropertyGroup): boolean {
	return getPropertiesInGroup(group).length === 2;
}
