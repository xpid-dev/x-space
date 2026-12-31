import type {
	CardDeck,
	CardSpace,
	ColorGroup,
	CornerKind,
	CornerSpace,
	GalaxySpace,
	PropertySpace,
	Space,
	SpaceIndex,
	SpaceVisual,
} from "./types";

export const BOARD_SIZE = 28;
export const WARP_DISTANCE = 14;
export const EARTH_GRANT = 200;
export const FUEL_COST = 50;
export const BLACK_HOLE_MAX_TURNS = 3;

const sectorTokens: Record<ColorGroup, string> = {
	"inner-rock": "var(--sector-inner-rock)",
	"red-frontier": "var(--sector-red-frontier)",
	"asteroid-belt": "var(--sector-asteroid-belt)",
	"jovian-system": "var(--sector-jovian-system)",
	"ringed-sector": "var(--sector-ringed-sector)",
	"ice-giants": "var(--sector-ice-giants)",
	"kuiper-edge": "var(--sector-kuiper-edge)",
	"home-orbit": "var(--sector-home-orbit)",
};

function property(
	index: SpaceIndex,
	name: string,
	colorGroup: ColorGroup,
	visual: SpaceVisual,
	price: number,
	rentTiers: PropertySpace["rentTiers"],
): PropertySpace {
	return {
		kind: "property",
		index,
		name,
		colorGroup,
		colorToken: sectorTokens[colorGroup],
		visual,
		price,
		rentTiers,
	};
}

function galaxy(index: SpaceIndex, name: string, price: number): GalaxySpace {
	return {
		kind: "galaxy",
		index,
		name,
		colorGroup: "galaxy",
		colorToken: "var(--space-galaxy)",
		visual: "galaxy",
		price,
		rentTiers: [25, 50, 100, 200],
	};
}

function card(index: SpaceIndex, name: string, deck: CardDeck): CardSpace {
	return {
		kind: "card",
		index,
		name,
		colorGroup: deck,
		deck,
		colorToken: deck === "anomaly" ? "var(--space-anomaly)" : "var(--space-subspace)",
		visual: deck,
		price: 0,
		rentTiers: [],
	};
}

function corner(
	index: SpaceIndex,
	name: string,
	kind: CornerKind,
	colorToken: string,
	visual: SpaceVisual,
	details: Pick<CornerSpace, "grant" | "pairedIndex" | "warpDistance" | "fuelCost" | "maxTurns">,
): CornerSpace {
	return {
		kind: "corner",
		index,
		name,
		corner: kind,
		colorGroup: kind,
		colorToken,
		visual,
		price: 0,
		rentTiers: [],
		...details,
	};
}

const board = [
	corner(0, "Earth (GO)", "earth", "var(--corner-earth)", "earth", {
		grant: EARTH_GRANT,
		pairedIndex: null,
		warpDistance: 0,
		fuelCost: 0,
		maxTurns: 0,
	}),
	property(1, "Mercury", "inner-rock", "rock", 120, [12, 24, 48, 72, 120]),
	property(2, "Venus", "inner-rock", "rock", 140, [14, 28, 56, 84, 140]),
	galaxy(3, "Andromeda", 200),
	card(4, "Cosmic Anomaly", "anomaly"),
	property(5, "Mars", "red-frontier", "rock", 180, [18, 36, 72, 108, 180]),
	property(6, "Phobos", "red-frontier", "rock", 200, [20, 40, 80, 120, 200]),
	corner(7, "Wormhole Alpha", "wormhole", "var(--corner-wormhole)", "wormhole", {
		grant: 0,
		pairedIndex: 21,
		warpDistance: WARP_DISTANCE,
		fuelCost: 0,
		maxTurns: 0,
	}),
	property(8, "Ceres", "asteroid-belt", "rock", 220, [22, 44, 88, 132, 220]),
	property(9, "Vesta", "asteroid-belt", "rock", 240, [24, 48, 96, 144, 240]),
	galaxy(10, "Whirlpool", 250),
	card(11, "Subspace Transmission", "transmission"),
	property(12, "Jupiter", "jovian-system", "gas-giant", 260, [26, 52, 104, 156, 260]),
	property(13, "Europa", "jovian-system", "moon", 280, [28, 56, 112, 168, 280]),
	corner(14, "Black Hole", "black-hole", "var(--corner-blackhole)", "black-hole", {
		grant: 0,
		pairedIndex: null,
		warpDistance: 0,
		fuelCost: FUEL_COST,
		maxTurns: BLACK_HOLE_MAX_TURNS,
	}),
	property(15, "Saturn", "ringed-sector", "gas-giant", 300, [30, 60, 120, 180, 300]),
	property(16, "Titan", "ringed-sector", "moon", 320, [32, 64, 128, 192, 320]),
	galaxy(17, "Sombrero", 300),
	card(18, "Cosmic Anomaly", "anomaly"),
	property(19, "Uranus", "ice-giants", "gas-giant", 340, [34, 68, 136, 204, 340]),
	property(20, "Neptune", "ice-giants", "gas-giant", 360, [36, 72, 144, 216, 360]),
	corner(21, "Wormhole Beta", "wormhole", "var(--corner-wormhole)", "wormhole", {
		grant: 0,
		pairedIndex: 7,
		warpDistance: WARP_DISTANCE,
		fuelCost: 0,
		maxTurns: 0,
	}),
	property(22, "Pluto", "kuiper-edge", "rock", 380, [38, 76, 152, 228, 380]),
	property(23, "Eris", "kuiper-edge", "rock", 400, [40, 80, 160, 240, 400]),
	galaxy(24, "Triangulum", 350),
	card(25, "Subspace Transmission", "transmission"),
	property(26, "Orbital Gateway", "home-orbit", "gateway", 450, [45, 90, 180, 270, 450]),
	property(27, "The Moon", "home-orbit", "moon", 500, [50, 100, 200, 300, 500]),
] as const satisfies readonly Space[];

type BoardWith28Spaces<T extends readonly Space[]> = T["length"] extends 28 ? T : never;

/** The tuple length is checked at compile time; geometry deliberately lives in the view. */
export const BOARD: BoardWith28Spaces<typeof board> = board;

export function isSpaceIndex(value: number): value is SpaceIndex {
	return Number.isInteger(value) && value >= 0 && value < BOARD_SIZE;
}

export function getSpace(index: SpaceIndex): Space {
	return BOARD[index];
}
