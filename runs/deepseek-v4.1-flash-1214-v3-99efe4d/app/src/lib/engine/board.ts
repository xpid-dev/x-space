import type {
	CardDeck,
	CardSpace,
	ColorGroup,
	CornerKind,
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

export const COLOR_GROUPS: readonly ColorGroup[] = [
	"inner-rock",
	"red-frontier",
	"asteroid-belt",
	"jovian-system",
	"ringed-sector",
	"ice-giants",
	"kuiper-edge",
	"home-orbit",
];

function property(
	index: number,
	id: string,
	name: string,
	colorGroup: ColorGroup,
	price: number,
	rentTiers: PropertySpace["rentTiers"],
): PropertySpace {
	return { kind: "property", index, id, name, colorGroup, price, rentTiers };
}

function galaxy(
	index: number,
	id: string,
	name: string,
	price: number,
	rentByGalaxyCount: GalaxySpace["rentByGalaxyCount"],
): GalaxySpace {
	return { kind: "galaxy", index, id, name, price, rentByGalaxyCount };
}

function card(index: number, id: string, deck: CardDeck): CardSpace {
	const name = deck === "cosmic-anomaly" ? "Cosmic Anomaly" : "Subspace Transmission";
	return { kind: "card", index, id, name, deck };
}

function corner(index: number, id: string, name: string, kind: CornerKind): CornerSpace {
	return { kind: "corner", index, id, name, corner: kind };
}

/**
 * The 28-space clockwise ring, starting at Earth (0, bottom-right in the reference
 * square) and ending at The Moon (27). Ring order is a rules invariant; rendered
 * coordinates live in the view layer so the board can adapt to any viewport.
 */
export const BOARD: readonly Space[] = [
	corner(0, "earth", "Earth", "earth"),
	property(1, "mercury", "Mercury", "inner-rock", 60, [10, 30, 90, 160, 250]),
	property(2, "venus", "Venus", "inner-rock", 60, [12, 35, 100, 180, 275]),
	galaxy(3, "andromeda", "Andromeda", 180, [25, 50, 100, 200]),
	card(4, "cosmic-anomaly-1", "cosmic-anomaly"),
	property(5, "mars", "Mars", "red-frontier", 100, [18, 50, 140, 250, 400]),
	property(6, "phobos", "Phobos", "red-frontier", 100, [20, 55, 150, 270, 425]),
	corner(7, "wormhole-alpha", "Wormhole Alpha", "wormhole-alpha"),
	property(8, "ceres", "Ceres", "asteroid-belt", 120, [24, 65, 180, 320, 500]),
	property(9, "vesta", "Vesta", "asteroid-belt", 140, [28, 75, 200, 360, 550]),
	galaxy(10, "whirlpool", "Whirlpool", 220, [30, 60, 120, 240]),
	card(11, "subspace-transmission-1", "subspace-transmission"),
	property(12, "jupiter", "Jupiter", "jovian-system", 160, [34, 90, 240, 420, 650]),
	property(13, "europa", "Europa", "jovian-system", 180, [38, 100, 270, 460, 700]),
	corner(14, "black-hole", "Black Hole", "black-hole"),
	property(15, "saturn", "Saturn", "ringed-sector", 200, [44, 120, 320, 520, 780]),
	property(16, "titan", "Titan", "ringed-sector", 220, [48, 130, 350, 560, 820]),
	galaxy(17, "sombrero", "Sombrero", 260, [35, 70, 140, 280]),
	card(18, "cosmic-anomaly-2", "cosmic-anomaly"),
	property(19, "uranus", "Uranus", "ice-giants", 240, [56, 150, 400, 620, 900]),
	property(20, "neptune", "Neptune", "ice-giants", 260, [60, 160, 430, 660, 950]),
	corner(21, "wormhole-beta", "Wormhole Beta", "wormhole-beta"),
	property(22, "pluto", "Pluto", "kuiper-edge", 280, [68, 180, 470, 720, 1050]),
	property(23, "eris", "Eris", "kuiper-edge", 300, [72, 190, 500, 760, 1100]),
	galaxy(24, "triangulum", "Triangulum", 300, [40, 80, 160, 320]),
	card(25, "subspace-transmission-2", "subspace-transmission"),
	property(26, "orbital-gateway", "Orbital Gateway", "home-orbit", 350, [90, 240, 600, 900, 1300]),
	property(27, "the-moon", "The Moon", "home-orbit", 400, [110, 300, 750, 1100, 1600]),
];

const SPACE_BY_INDEX: readonly Space[] = BOARD;

export function getSpace(index: number): Space {
	const space = SPACE_BY_INDEX[index];
	if (!space) {
		throw new RangeError(`Space index out of range: ${index}`);
	}
	return space;
}

export function isPropertySpace(space: Space): space is PropertySpace {
	return space.kind === "property";
}

export function isGalaxySpace(space: Space): space is GalaxySpace {
	return space.kind === "galaxy";
}

export function propertyGroupIndexes(group: ColorGroup): readonly number[] {
	return BOARD.filter(
		(space): space is PropertySpace => space.kind === "property" && space.colorGroup === group,
	).map((space) => space.index);
}
