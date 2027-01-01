import type { CardDeck, CornerKind, GalaxyName, PropertySpace, Sector, Space } from "./types.js";

/** Starting credits for every player (M1 documented default). */
export const STARTING_CREDITS = 1500;
/** Mission Grant collected when passing or landing on Earth. */
export const EARTH_PAYOUT = 200;
/** Fuel cost to buy out of the Black Hole. */
export const BLACK_HOLE_ESCAPE_COST = 50;
/** Failed escape rolls after which the fee is auto-paid and the ship moves. */
export const BLACK_HOLE_MAX_FAILED_ROLLS = 3;

interface SideSpec {
	firstPair: readonly (readonly [string, number])[];
	secondPair: readonly (readonly [string, number])[];
	galaxy: GalaxyName;
	deck: CardDeck;
	firstSector: Sector;
	secondSector: Sector;
}

const SIDES: readonly SideSpec[] = [
	{
		firstPair: [
			["Mercury", 60],
			["Venus", 80],
		],
		secondPair: [
			["Mars", 100],
			["Phobos", 120],
		],
		galaxy: "Andromeda",
		deck: "cosmic-anomaly",
		firstSector: "inner-rock",
		secondSector: "red-frontier",
	},
	{
		firstPair: [
			["Ceres", 140],
			["Vesta", 160],
		],
		secondPair: [
			["Jupiter", 180],
			["Europa", 200],
		],
		galaxy: "Whirlpool",
		deck: "subspace-transmission",
		firstSector: "asteroid-belt",
		secondSector: "jovian-system",
	},
	{
		firstPair: [
			["Saturn", 220],
			["Titan", 240],
		],
		secondPair: [
			["Uranus", 260],
			["Neptune", 280],
		],
		galaxy: "Sombrero",
		deck: "cosmic-anomaly",
		firstSector: "ringed-sector",
		secondSector: "ice-giants",
	},
	{
		firstPair: [
			["Pluto", 300],
			["Eris", 320],
		],
		secondPair: [
			["Orbital Gateway", 360],
			["The Moon", 400],
		],
		galaxy: "Triangulum",
		deck: "subspace-transmission",
		firstSector: "kuiper-edge",
		secondSector: "home-orbit",
	},
];

function makeProperty(index: number, name: string, price: number, sector: Sector): PropertySpace {
	const baseRent = Math.round(price / 5);
	// Placeholder rent curve (M2 owns the real one): base, 2x, 3x, 5x, starbase 8x.
	return {
		kind: "property",
		index,
		name,
		sector,
		price,
		baseRent,
		rentTiers: [baseRent, baseRent * 2, baseRent * 3, baseRent * 5, baseRent * 8],
	};
}

const CORNERS: readonly { index: number; name: string; corner: CornerKind }[] = [
	{ index: 0, name: "Earth", corner: "earth" },
	{ index: 7, name: "Wormhole Alpha", corner: "wormhole-alpha" },
	{ index: 14, name: "Black Hole", corner: "blackhole" },
	{ index: 21, name: "Wormhole Beta", corner: "wormhole-beta" },
];

function pairAt(
	pair: readonly (readonly [string, number])[],
	at: number,
): readonly [string, number] {
	const entry = pair[at];
	if (!entry) throw new Error("side pair incomplete");
	return entry;
}

function buildBoard(): readonly Space[] {
	const slots: (Space | undefined)[] = new Array<Space | undefined>(28);
	for (const corner of CORNERS) {
		slots[corner.index] = {
			kind: "corner",
			index: corner.index,
			name: corner.name,
			corner: corner.corner,
		};
	}
	SIDES.forEach((side, sideIdx) => {
		const start = sideIdx * 7 + 1;
		const first = pairAt(side.firstPair, 0);
		const second = pairAt(side.firstPair, 1);
		const third = pairAt(side.secondPair, 0);
		const fourth = pairAt(side.secondPair, 1);
		slots[start] = makeProperty(start, first[0], first[1], side.firstSector);
		slots[start + 1] = makeProperty(start + 1, second[0], second[1], side.firstSector);
		slots[start + 2] = { kind: "galaxy", index: start + 2, name: side.galaxy, galaxy: side.galaxy };
		slots[start + 3] = {
			kind: "card",
			index: start + 3,
			name: side.deck === "cosmic-anomaly" ? "Cosmic Anomaly" : "Subspace Transmission",
			deck: side.deck,
		};
		slots[start + 4] = makeProperty(start + 4, third[0], third[1], side.secondSector);
		slots[start + 5] = makeProperty(start + 5, fourth[0], fourth[1], side.secondSector);
	});
	const result: Space[] = [];
	for (const slot of slots) {
		if (!slot) throw new Error("board definition incomplete");
		result.push(slot);
	}
	return result;
}

/** The 28-space clockwise ring. Geometry-agnostic: no grid coordinates here. */
export const BOARD_SPACES: readonly Space[] = buildBoard();
