import type {
	CardDeck,
	CardSpace,
	CornerMechanic,
	CornerSpace,
	GalaxySpace,
	PropertySpace,
	SectorId,
	Space,
	SpaceIndex,
} from "./types";
import { BOARD_SIZE } from "./types";

const sectorAccent: Record<Extract<SectorId, string>, string> = {
	"inner-rock": "var(--sector-inner-rock)",
	"red-frontier": "var(--sector-red-frontier)",
	"asteroid-belt": "var(--sector-asteroid-belt)",
	"jovian-system": "var(--sector-jovian-system)",
	"ringed-sector": "var(--sector-ringed-sector)",
	"ice-giants": "var(--sector-ice-giants)",
	"kuiper-edge": "var(--sector-kuiper-edge)",
	"home-orbit": "var(--sector-home-orbit)",
	galaxy: "var(--space-galaxy)",
	anomaly: "var(--space-anomaly)",
	transmission: "var(--space-subspace)",
	earth: "var(--corner-earth)",
	wormhole: "var(--corner-wormhole)",
	"black-hole": "var(--corner-blackhole)",
};

function corner(
	index: SpaceIndex,
	name: string,
	mechanic: CornerMechanic,
	colorGroup: SectorId,
	label = name,
): CornerSpace {
	return {
		index,
		name,
		label,
		mechanic,
		colorGroup,
		accent: sectorAccent[colorGroup],
		kind: "corner",
	};
}

function property(
	index: SpaceIndex,
	name: string,
	sector: PropertySpace["sector"],
	price: number,
	rentTiers: readonly number[],
): PropertySpace {
	return {
		index,
		name,
		label: name,
		kind: "property",
		sector,
		colorGroup: sector,
		accent: sectorAccent[sector],
		price,
		rentTiers,
	};
}

function galaxy(index: SpaceIndex, name: string, price = 200): GalaxySpace {
	return {
		index,
		name,
		label: name,
		kind: "galaxy",
		colorGroup: "galaxy",
		accent: sectorAccent.galaxy,
		price,
		rents: [25, 50, 100, 200],
	};
}

function card(index: SpaceIndex, name: string, deck: CardDeck): CardSpace {
	return {
		index,
		name,
		label: name,
		kind: "card",
		deck,
		colorGroup: deck,
		accent: sectorAccent[deck],
	};
}

/** The canonical clockwise ring. Rendered coordinates deliberately live in the view layer. */
export const BOARD: readonly Space[] = [
	corner(0, "Earth", "earth", "earth", "Earth (GO)"),
	property(1, "Mercury", "inner-rock", 60, [10, 30, 90, 160, 250]),
	property(2, "Venus", "inner-rock", 60, [20, 40, 100, 200, 300]),
	galaxy(3, "Andromeda"),
	card(4, "Cosmic Anomaly", "anomaly"),
	property(5, "Mars", "red-frontier", 100, [30, 90, 270, 400, 550]),
	property(6, "Phobos", "red-frontier", 100, [50, 120, 300, 450, 600]),
	corner(7, "Wormhole Alpha", "wormhole-alpha", "wormhole"),
	property(8, "Ceres", "asteroid-belt", 120, [45, 150, 350, 450, 625]),
	property(9, "Vesta", "asteroid-belt", 120, [60, 180, 400, 500, 700]),
	galaxy(10, "Whirlpool"),
	card(11, "Subspace Transmission", "transmission"),
	property(12, "Jupiter", "jovian-system", 140, [70, 200, 550, 600, 800]),
	property(13, "Europa", "jovian-system", 140, [90, 240, 600, 700, 900]),
	corner(14, "Black Hole", "black-hole", "black-hole", "Black Hole (Jail)"),
	property(15, "Saturn", "ringed-sector", 160, [100, 300, 750, 900, 1_000]),
	property(16, "Titan", "ringed-sector", 160, [120, 350, 800, 950, 1_100]),
	galaxy(17, "Sombrero"),
	card(18, "Cosmic Anomaly", "anomaly"),
	property(19, "Uranus", "ice-giants", 180, [130, 350, 850, 1_000, 1_100]),
	property(20, "Neptune", "ice-giants", 180, [150, 400, 900, 1_100, 1_200]),
	corner(21, "Wormhole Beta", "wormhole-beta", "wormhole"),
	property(22, "Pluto", "kuiper-edge", 220, [180, 400, 900, 1_100, 1_300]),
	property(23, "Eris", "kuiper-edge", 220, [200, 450, 950, 1_150, 1_350]),
	galaxy(24, "Triangulum"),
	card(25, "Subspace Transmission", "transmission"),
	property(26, "Orbital Gateway", "home-orbit", 260, [200, 450, 1_000, 1_200, 1_400]),
	property(27, "The Moon", "home-orbit", 260, [220, 500, 1_100, 1_300, 1_500]),
];

export function spaceAt(index: SpaceIndex): Space {
	if (!Number.isInteger(index) || index < 0 || index >= BOARD_SIZE) {
		throw new Error(`Invalid board position: ${index}`);
	}
	const space = BOARD[index];
	if (!space) throw new Error(`Missing board space: ${index}`);
	return space;
}

export function isCorner(index: SpaceIndex): boolean {
	return index % 7 === 0;
}
