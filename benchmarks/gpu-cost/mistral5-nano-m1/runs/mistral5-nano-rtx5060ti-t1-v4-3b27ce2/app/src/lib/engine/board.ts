import type {
	CardSpace,
	ColorGroup,
	CornerSpace,
	GalaxySpace,
	PropertySpace,
	Space,
} from "./types";

export const BOARD_SIZE = 28;
export const EARTH_INDEX = 0;
export const WORMHOLE_ALPHA_INDEX = 7;
export const BLACK_HOLE_INDEX = 14;
export const WORMHOLE_BETA_INDEX = 21;
export const STARTING_CREDITS = 1500;
export const EARTH_GRANT = 200;
export const BLACK_HOLE_ESCAPE_COST = 50;

const SECTOR_COLORS: Record<ColorGroup, string> = {
	"Inner Rock": "#d97a4a",
	"Red Frontier": "#e8534a",
	"Asteroid Belt": "#d6a447",
	"Jovian System": "#f29a4b",
	"Ringed Sector": "#3ec9a7",
	"Ice Giants": "#3cc8f2",
	"Kuiper Edge": "#6f86ff",
	"Home Orbit": "#c59bff",
};

function property(
	index: number,
	name: string,
	colorGroup: ColorGroup,
	price: number,
	rents: readonly number[],
): PropertySpace {
	return {
		index,
		name,
		kind: "property",
		sector: colorGroup,
		colorGroup,
		color: SECTOR_COLORS[colorGroup],
		price,
		rents,
	};
}

function galaxy(index: number, name: string, price: number, rents: readonly number[]): GalaxySpace {
	return { index, name, kind: "galaxy", sector: "galaxy", color: "#58b8ff", price, rents };
}

function card(index: number, name: string, deck: CardSpace["deck"]): CardSpace {
	return {
		index,
		name,
		kind: "card",
		sector: deck,
		color: deck === "anomaly" ? "#ff7a59" : "#4be1ff",
		price: 0,
		rents: [],
		deck,
	};
}

function corner(
	index: number,
	name: string,
	corner: CornerSpace["corner"],
	color: string,
): CornerSpace {
	const sector = corner === "earth" ? "earth" : corner === "black-hole" ? "black-hole" : "wormhole";
	return { index, name, kind: "corner", corner, sector, color, price: 0, rents: [] };
}

/** Canonical clockwise ring. Rendered coordinates deliberately do not live here. */
export const BOARD: readonly Space[] = [
	corner(0, "Earth (GO)", "earth", "#4fe3a5"),
	property(1, "Mercury", "Inner Rock", 60, [10, 30, 90, 160, 250]),
	property(2, "Venus", "Inner Rock", 60, [10, 30, 90, 160, 250]),
	galaxy(3, "Andromeda", 120, [40, 80, 160, 320, 640]),
	card(4, "Cosmic Anomaly", "anomaly"),
	property(5, "Mars", "Red Frontier", 100, [20, 60, 180, 320, 450]),
	property(6, "Phobos", "Red Frontier", 100, [20, 60, 180, 320, 450]),
	corner(7, "Wormhole Alpha", "wormhole-alpha", "#8f7bff"),
	property(8, "Ceres", "Asteroid Belt", 140, [30, 90, 270, 400, 550]),
	property(9, "Vesta", "Asteroid Belt", 140, [30, 90, 270, 400, 550]),
	galaxy(10, "Whirlpool", 120, [40, 80, 160, 320, 640]),
	card(11, "Subspace Transmission", "transmission"),
	property(12, "Jupiter", "Jovian System", 180, [40, 100, 300, 450, 600]),
	property(13, "Europa", "Jovian System", 180, [40, 100, 300, 450, 600]),
	corner(14, "Black Hole (Jail)", "black-hole", "#ff5c77"),
	property(15, "Saturn", "Ringed Sector", 220, [50, 150, 450, 600, 750]),
	property(16, "Titan", "Ringed Sector", 220, [50, 150, 450, 600, 750]),
	galaxy(17, "Sombrero", 120, [40, 80, 160, 320, 640]),
	card(18, "Cosmic Anomaly", "anomaly"),
	property(19, "Uranus", "Ice Giants", 260, [60, 180, 500, 700, 900]),
	property(20, "Neptune", "Ice Giants", 260, [60, 180, 500, 700, 900]),
	corner(21, "Wormhole Beta", "wormhole-beta", "#8f7bff"),
	property(22, "Pluto", "Kuiper Edge", 300, [80, 200, 600, 800, 1000]),
	property(23, "Eris", "Kuiper Edge", 300, [80, 200, 600, 800, 1000]),
	galaxy(24, "Triangulum", 120, [40, 80, 160, 320, 640]),
	card(25, "Subspace Transmission", "transmission"),
	property(26, "Orbital Gateway", "Home Orbit", 400, [100, 250, 700, 900, 1100]),
	property(27, "The Moon", "Home Orbit", 400, [100, 250, 700, 900, 1100]),
];

export function getSpace(index: number): Space {
	const space = BOARD[index];
	if (!space) throw new RangeError(`Unknown board index: ${index}`);
	return space;
}
