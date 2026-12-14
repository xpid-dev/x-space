import type {
	ColorGroup,
	CornerSpace,
	GalaxySpace,
	PropertyGroupId,
	PropertySpace,
	Space,
} from "./types";

export const BOARD_SIZE = 28;
export const GRID_SIZE = 8;
export const EARTH_INDEX = 0;
export const WORMHOLE_ALPHA_INDEX = 7;
export const BLACK_HOLE_INDEX = 14;
export const WORMHOLE_BETA_INDEX = 21;
export const THE_MOON_INDEX = 27;

export const EARTH_GRANT = 200;
export const STARTING_CREDITS = 1500;
export const BLACK_HOLE_FUEL_COST = 50;
export const BLACK_HOLE_AUTO_ESCAPE_TURN = 3;

export const COLOR_GROUPS: readonly ColorGroup[] = [
	{
		id: "inner-rock",
		name: "Inner Rock",
		color: "#f59e0b",
		glow: "rgba(245, 158, 11, 0.45)",
		spaceIndices: [1, 2],
	},
	{
		id: "red-frontier",
		name: "Red Frontier",
		color: "#fb7185",
		glow: "rgba(251, 113, 133, 0.45)",
		spaceIndices: [5, 6],
	},
	{
		id: "asteroid-belt",
		name: "Asteroid Belt",
		color: "#a78bfa",
		glow: "rgba(167, 139, 250, 0.45)",
		spaceIndices: [8, 9],
	},
	{
		id: "jovian-system",
		name: "Jovian System",
		color: "#38bdf8",
		glow: "rgba(56, 189, 248, 0.45)",
		spaceIndices: [12, 13],
	},
	{
		id: "ringed-sector",
		name: "Ringed Sector",
		color: "#facc15",
		glow: "rgba(250, 204, 21, 0.4)",
		spaceIndices: [15, 16],
	},
	{
		id: "ice-giants",
		name: "Ice Giants",
		color: "#22d3ee",
		glow: "rgba(34, 211, 238, 0.45)",
		spaceIndices: [19, 20],
	},
	{
		id: "kuiper-edge",
		name: "Kuiper Edge",
		color: "#c084fc",
		glow: "rgba(192, 132, 252, 0.45)",
		spaceIndices: [22, 23],
	},
	{
		id: "home-orbit",
		name: "Home Orbit",
		color: "#34d399",
		glow: "rgba(52, 211, 153, 0.45)",
		spaceIndices: [26, 27],
	},
];

export const COLOR_GROUP_BY_ID: Readonly<Record<PropertyGroupId, ColorGroup>> = Object.fromEntries(
	COLOR_GROUPS.map((group) => [group.id, group]),
) as Record<PropertyGroupId, ColorGroup>;

/** Grid coordinates for a perimeter space on the 8x8 board, clockwise from Earth (bottom-right). */
export function perimeterCoordinate(index: number): { row: number; col: number } {
	if (!Number.isInteger(index) || index < 0 || index >= BOARD_SIZE) {
		throw new RangeError(`Space index ${index} is outside the 28-space board.`);
	}
	if (index <= 7) return { row: 7, col: 7 - index };
	if (index <= 14) return { row: 7 - (index - 7), col: 0 };
	if (index <= 21) return { row: 0, col: index - 14 };
	return { row: index - 21, col: 7 };
}

interface PropertySeed {
	index: number;
	name: string;
	group: PropertyGroupId;
	basePrice: number;
	rentTiers: readonly [number, number, number, number, number];
}

const PROPERTY_SEEDS: readonly PropertySeed[] = [
	{
		index: 1,
		name: "Mercury",
		group: "inner-rock",
		basePrice: 60,
		rentTiers: [4, 20, 60, 140, 280],
	},
	{ index: 2, name: "Venus", group: "inner-rock", basePrice: 70, rentTiers: [6, 30, 90, 200, 380] },
	{
		index: 5,
		name: "Mars",
		group: "red-frontier",
		basePrice: 100,
		rentTiers: [10, 40, 100, 220, 420],
	},
	{
		index: 6,
		name: "Phobos",
		group: "red-frontier",
		basePrice: 110,
		rentTiers: [12, 50, 120, 260, 480],
	},
	{
		index: 8,
		name: "Ceres",
		group: "asteroid-belt",
		basePrice: 140,
		rentTiers: [14, 60, 150, 320, 560],
	},
	{
		index: 9,
		name: "Vesta",
		group: "asteroid-belt",
		basePrice: 150,
		rentTiers: [16, 70, 180, 380, 650],
	},
	{
		index: 12,
		name: "Jupiter",
		group: "jovian-system",
		basePrice: 180,
		rentTiers: [18, 80, 200, 420, 720],
	},
	{
		index: 13,
		name: "Europa",
		group: "jovian-system",
		basePrice: 190,
		rentTiers: [20, 90, 230, 460, 800],
	},
	{
		index: 15,
		name: "Saturn",
		group: "ringed-sector",
		basePrice: 220,
		rentTiers: [22, 100, 260, 520, 900],
	},
	{
		index: 16,
		name: "Titan",
		group: "ringed-sector",
		basePrice: 230,
		rentTiers: [24, 110, 290, 580, 1000],
	},
	{
		index: 19,
		name: "Uranus",
		group: "ice-giants",
		basePrice: 260,
		rentTiers: [26, 120, 320, 640, 1100],
	},
	{
		index: 20,
		name: "Neptune",
		group: "ice-giants",
		basePrice: 270,
		rentTiers: [28, 130, 350, 700, 1200],
	},
	{
		index: 22,
		name: "Pluto",
		group: "kuiper-edge",
		basePrice: 300,
		rentTiers: [30, 140, 380, 760, 1300],
	},
	{
		index: 23,
		name: "Eris",
		group: "kuiper-edge",
		basePrice: 320,
		rentTiers: [34, 160, 420, 840, 1450],
	},
	{
		index: 26,
		name: "Orbital Gateway",
		group: "home-orbit",
		basePrice: 350,
		rentTiers: [38, 180, 460, 920, 1600],
	},
	{
		index: 27,
		name: "The Moon",
		group: "home-orbit",
		basePrice: 400,
		rentTiers: [50, 220, 600, 1200, 2000],
	},
];

function makeProperty(seed: PropertySeed): PropertySpace {
	const { row, col } = perimeterCoordinate(seed.index);
	return {
		index: seed.index,
		name: seed.name,
		kind: "property",
		row,
		col,
		group: seed.group,
		basePrice: seed.basePrice,
		baseRent: seed.rentTiers[0],
		rentTiers: seed.rentTiers,
		upgradeCost: Math.round(seed.basePrice / 2),
	};
}

interface GalaxySeed {
	index: number;
	name: string;
	basePrice: number;
}

const GALAXY_RENTS = [25, 50, 100, 200] as const;

const GALAXY_SEEDS: readonly GalaxySeed[] = [
	{ index: 3, name: "Andromeda", basePrice: 160 },
	{ index: 10, name: "Whirlpool", basePrice: 180 },
	{ index: 17, name: "Sombrero", basePrice: 200 },
	{ index: 24, name: "Triangulum", basePrice: 220 },
];

function makeGalaxy(seed: GalaxySeed): GalaxySpace {
	const { row, col } = perimeterCoordinate(seed.index);
	return {
		index: seed.index,
		name: seed.name,
		kind: "galaxy",
		row,
		col,
		basePrice: seed.basePrice,
		rentByGalaxyCount: GALAXY_RENTS,
	};
}

const CARD_SEEDS: readonly {
	index: number;
	name: string;
	deck: "cosmic-anomaly" | "subspace-transmission";
}[] = [
	{ index: 4, name: "Cosmic Anomaly", deck: "cosmic-anomaly" },
	{ index: 11, name: "Subspace Transmission", deck: "subspace-transmission" },
	{ index: 18, name: "Cosmic Anomaly", deck: "cosmic-anomaly" },
	{ index: 25, name: "Subspace Transmission", deck: "subspace-transmission" },
];

function makeCard(seed: (typeof CARD_SEEDS)[number]) {
	const { row, col } = perimeterCoordinate(seed.index);
	return {
		index: seed.index,
		name: seed.name,
		kind: "card" as const,
		row,
		col,
		deck: seed.deck,
	};
}

const CORNER_SEEDS: readonly {
	index: number;
	name: string;
	corner: CornerSpace["corner"];
	grant?: number;
	warpTarget?: number;
}[] = [
	{
		index: EARTH_INDEX,
		name: "Earth",
		corner: "earth",
		grant: EARTH_GRANT,
	},
	{
		index: WORMHOLE_ALPHA_INDEX,
		name: "Wormhole Alpha",
		corner: "wormhole-alpha",
		warpTarget: WORMHOLE_BETA_INDEX,
	},
	{
		index: BLACK_HOLE_INDEX,
		name: "Black Hole",
		corner: "black-hole",
	},
	{
		index: WORMHOLE_BETA_INDEX,
		name: "Wormhole Beta",
		corner: "wormhole-beta",
		warpTarget: WORMHOLE_ALPHA_INDEX,
	},
];

function makeCorner(seed: (typeof CORNER_SEEDS)[number]): CornerSpace {
	const { row, col } = perimeterCoordinate(seed.index);
	return {
		index: seed.index,
		name: seed.name,
		kind: "corner",
		row,
		col,
		corner: seed.corner,
		...(seed.grant !== undefined ? { grant: seed.grant } : {}),
		...(seed.warpTarget !== undefined ? { warpTarget: seed.warpTarget } : {}),
	};
}

function buildBoard(): readonly Space[] {
	const spaces: (Space | undefined)[] = new Array(BOARD_SIZE);
	for (const seed of PROPERTY_SEEDS) spaces[seed.index] = makeProperty(seed);
	for (const seed of GALAXY_SEEDS) spaces[seed.index] = makeGalaxy(seed);
	for (const seed of CARD_SEEDS) spaces[seed.index] = makeCard(seed);
	for (const seed of CORNER_SEEDS) spaces[seed.index] = makeCorner(seed);

	for (let i = 0; i < BOARD_SIZE; i++) {
		if (!spaces[i]) throw new Error(`Board definition is missing space ${i}.`);
	}
	return spaces as Space[];
}

export const BOARD: readonly Space[] = buildBoard();

export function getSpace(index: number): Space {
	const normalized = ((index % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
	const space = BOARD[normalized];
	if (!space) throw new RangeError(`No board space at index ${index}.`);
	return space;
}

export const WORMHOLE_WARPS: Readonly<Record<number, number>> = {
	[WORMHOLE_ALPHA_INDEX]: WORMHOLE_BETA_INDEX,
	[WORMHOLE_BETA_INDEX]: WORMHOLE_ALPHA_INDEX,
};
