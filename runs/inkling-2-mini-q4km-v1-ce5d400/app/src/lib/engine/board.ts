/**
 * Static 28-space board configuration.
 *
 * The board wraps clockwise around the 8x8 grid perimeter, starting at Earth
 * (Space 0, bottom-right) and passing through Wormhole Alpha (7, bottom-left),
 * the Black Hole (14, top-left) and Wormhole Beta (21, top-right) before
 * returning via The Moon (27, lower-right edge) to Earth.
 *
 * Coordinates are 0-indexed in the 8x8 CSS grid (row 0 = top).
 */
import type {
	CardSpace,
	CornerSpace,
	GalaxySpace,
	PropertyGroupId,
	PropertySpace,
	Space,
} from "./types";

export const BOARD_SIZE = 28;
export const GRID_SIZE = 8;

/** Distance (in spaces) warped by either wormhole. */
export const WORMHOLE_WARP = 14;

/** Earth payout: Mission Grant collected when passing or landing on Space 0. */
export const EARTH_PAYOUT = 200;

/* Corner indices */
export const EARTH_INDEX = 0;
export const WORMHOLE_ALPHA_INDEX = 7;
export const BLACK_HOLE_INDEX = 14;
export const WORMHOLE_BETA_INDEX = 21;

/* Card indices */
export const COSMIC_ANOMALY_INDICES = [4, 18];
export const SUBSPACE_TRANSMISSION_INDICES = [11, 25];

const PROPERTY_COLORS: Record<PropertyGroupId, string> = {
	"inner-rock": "#f0b429",
	"red-frontier": "#ef4444",
	"asteroid-belt": "#9ca3af",
	"jovian-system": "#fb923c",
	"ringed-sector": "#c084fc",
	"ice-giants": "#38bdf8",
	"kuiper-edge": "#818cf8",
	"home-orbit": "#34d399",
};

interface PropertyDef {
	name: string;
	index: number;
	row: number;
	col: number;
	groupId: PropertyGroupId;
	groupName: string;
	price: number;
	rent: readonly [number, number, number, number, number];
	description: string;
}

function property(def: PropertyDef): PropertySpace {
	return {
		kind: "property",
		index: def.index,
		name: def.name,
		row: def.row,
		col: def.col,
		groupId: def.groupId,
		groupName: def.groupName,
		groupColor: PROPERTY_COLORS[def.groupId],
		price: def.price,
		rentTiers: def.rent,
		description: def.description,
	};
}

const PROPERTIES: PropertySpace[] = [
	property({
		name: "Mercury",
		index: 1,
		row: 7,
		col: 6,
		groupId: "inner-rock",
		groupName: "Inner Rock",
		price: 100,
		rent: [5, 10, 15, 20, 30],
		description: "Shattered rocky world orbiting the Sun.",
	}),
	property({
		name: "Venus",
		index: 2,
		row: 7,
		col: 5,
		groupId: "inner-rock",
		groupName: "Inner Rock",
		price: 120,
		rent: [6, 12, 18, 24, 36],
		description: "Veiled and crushing, perfectly suited for outposts.",
	}),
	property({
		name: "Mars",
		index: 5,
		row: 7,
		col: 2,
		groupId: "red-frontier",
		groupName: "Red Frontier",
		price: 130,
		rent: [7, 14, 21, 28, 42],
		description: "Rust deserts with a thin, cold atmosphere.",
	}),
	property({
		name: "Phobos",
		index: 6,
		row: 7,
		col: 1,
		groupId: "red-frontier",
		groupName: "Red Frontier",
		price: 150,
		rent: [8, 16, 24, 32, 48],
		description: "Cratered moon, fast-orbiting and unpredictable.",
	}),
	property({
		name: "Ceres",
		index: 8,
		row: 6,
		col: 0,
		groupId: "asteroid-belt",
		groupName: "Asteroid Belt",
		price: 170,
		rent: [9, 18, 27, 36, 54],
		description: "The belt's largest dwarf planet.",
	}),
	property({
		name: "Vesta",
		index: 9,
		row: 5,
		col: 0,
		groupId: "asteroid-belt",
		groupName: "Asteroid Belt",
		price: 190,
		rent: [10, 20, 30, 40, 60],
		description: "Metallic asteroid, dense and lucrative.",
	}),
	property({
		name: "Jupiter",
		index: 12,
		row: 2,
		col: 0,
		groupId: "jovian-system",
		groupName: "Jovian System",
		price: 230,
		rent: [12, 24, 36, 48, 72],
		description: "Gas giant with endless trade lanes.",
	}),
	property({
		name: "Europa",
		index: 13,
		row: 1,
		col: 0,
		groupId: "jovian-system",
		groupName: "Jovian System",
		price: 250,
		rent: [13, 26, 39, 52, 78],
		description: "Icy ocean moon beneath a cracked crust.",
	}),
	property({
		name: "Saturn",
		index: 15,
		row: 0,
		col: 1,
		groupId: "ringed-sector",
		groupName: "Ringed Sector",
		price: 290,
		rent: [15, 30, 45, 60, 90],
		description: "Ringed giant, a slow and majestic trade hub.",
	}),
	property({
		name: "Titan",
		index: 16,
		row: 0,
		col: 2,
		groupId: "ringed-sector",
		groupName: "Ringed Sector",
		price: 310,
		rent: [16, 32, 48, 64, 96],
		description: "Thick-atmosphere moon, lakes of liquid methane.",
	}),
	property({
		name: "Uranus",
		index: 19,
		row: 0,
		col: 5,
		groupId: "ice-giants",
		groupName: "Ice Giants",
		price: 360,
		rent: [18, 36, 54, 72, 108],
		description: "Sideways ice giant with a pale blue glow.",
	}),
	property({
		name: "Neptune",
		index: 20,
		row: 0,
		col: 6,
		groupId: "ice-giants",
		groupName: "Ice Giants",
		price: 390,
		rent: [20, 40, 60, 80, 120],
		description: "Windiest world in the solar system.",
	}),
	property({
		name: "Pluto",
		index: 22,
		row: 1,
		col: 7,
		groupId: "kuiper-edge",
		groupName: "Kuiper Edge",
		price: 430,
		rent: [21, 42, 63, 84, 126],
		description: "Dwarf planet at the edge of the Kuiper Belt.",
	}),
	property({
		name: "Eris",
		index: 23,
		row: 2,
		col: 7,
		groupId: "kuiper-edge",
		groupName: "Kuiper Edge",
		price: 470,
		rent: [23, 46, 69, 92, 138],
		description: "Distant icy world beyond the Kuiper Edge.",
	}),
	property({
		name: "Orbital Gateway",
		index: 26,
		row: 5,
		col: 7,
		groupId: "home-orbit",
		groupName: "Home Orbit",
		price: 520,
		rent: [26, 52, 78, 104, 156],
		description: "Waystation orbiting Earth as an outpost hub.",
	}),
	property({
		name: "The Moon",
		index: 27,
		row: 6,
		col: 7,
		groupId: "home-orbit",
		groupName: "Home Orbit",
		price: 600,
		rent: [30, 60, 90, 120, 180],
		description: "The prime lunar estate — our crew's front door.",
	}),
];

const GALAXIES: GalaxySpace[] = [
	{
		kind: "galaxy",
		index: 3,
		name: "Andromeda",
		row: 7,
		col: 4,
		baseRent: 40,
		price: 200,
		description: "Warp Gate toward the neighboring galaxy.",
	},
	{
		kind: "galaxy",
		index: 10,
		name: "Whirlpool",
		row: 4,
		col: 0,
		baseRent: 38,
		price: 190,
		description: "Warp Gate spun by a reeling spiral arm.",
	},
	{
		kind: "galaxy",
		index: 17,
		name: "Sombrero",
		row: 0,
		col: 3,
		baseRent: 45,
		price: 225,
		description: "Warp Gate with a bright galactic core.",
	},
	{
		kind: "galaxy",
		index: 24,
		name: "Triangulum",
		row: 3,
		col: 7,
		baseRent: 50,
		price: 250,
		description: "Warp Gate in the third corner of the sky.",
	},
];

const CARDS: CardSpace[] = [
	{
		kind: "card",
		index: 4,
		name: "Cosmic Anomaly",
		row: 7,
		col: 3,
		cardType: "cosmic-anomaly",
		description: "High-variance cosmic event.",
	},
	{
		kind: "card",
		index: 11,
		name: "Subspace Transmission",
		row: 3,
		col: 0,
		cardType: "subspace-transmission",
		description: "Incoming signal from deep space.",
	},
	{
		kind: "card",
		index: 18,
		name: "Cosmic Anomaly",
		row: 0,
		col: 4,
		cardType: "cosmic-anomaly",
		description: "High-variance cosmic event.",
	},
	{
		kind: "card",
		index: 25,
		name: "Subspace Transmission",
		row: 4,
		col: 7,
		cardType: "subspace-transmission",
		description: "Incoming signal from deep space.",
	},
];

const CORNERS: CornerSpace[] = [
	{
		kind: "corner",
		corner: "earth",
		index: EARTH_INDEX,
		name: "Earth (GO)",
		row: 7,
		col: 7,
		description: "Mission Grant: collect 200 CR when passing or landing.",
	},
	{
		kind: "corner",
		corner: "wormhole-alpha",
		index: WORMHOLE_ALPHA_INDEX,
		name: "Wormhole Alpha",
		row: 7,
		col: 0,
		description: "Warps forward 14 spaces to Wormhole Beta.",
	},
	{
		kind: "corner",
		corner: "black-hole",
		index: BLACK_HOLE_INDEX,
		name: "Black Hole",
		row: 0,
		col: 0,
		description: "Traps your ship: roll doubles or pay fuel to escape.",
	},
	{
		kind: "corner",
		corner: "wormhole-beta",
		index: WORMHOLE_BETA_INDEX,
		name: "Wormhole Beta",
		row: 0,
		col: 7,
		description: "Warps forward 14 spaces to Wormhole Alpha, passing Earth.",
	},
];

export const SPACES: Space[] = [...CORNERS, ...PROPERTIES, ...GALAXIES, ...CARDS].sort(
	(a, b) => a.index - b.index,
);

export function getSpace(index: number): Space {
	const space = SPACES[index];
	if (!space) throw new Error(`Unknown space index: ${index}`);
	return space;
}

/** Key lookup for fast UI queries. */
export const SPACE_BY_INDEX: readonly Space[] = SPACES;
