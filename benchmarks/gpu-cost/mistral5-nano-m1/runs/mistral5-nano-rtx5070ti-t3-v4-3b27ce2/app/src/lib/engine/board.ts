import type {
	CardDeck,
	CornerId,
	GalaxySpace,
	PropertySpace,
	RentTiers,
	SectorId,
	Space,
} from "./types";

export const BOARD_SIZE = 28;
export const EARTH_INDEX = 0;
export const WORMHOLE_ALPHA_INDEX = 7;
export const BLACK_HOLE_INDEX = 14;
export const WORMHOLE_BETA_INDEX = 21;
export const WORMHOLE_DISTANCE = 14;

function property(
	index: number,
	name: string,
	sector: SectorId,
	price: number,
	rents: RentTiers,
): PropertySpace {
	return {
		index,
		name,
		kind: "property",
		sector,
		price,
		rents,
		accent: sector,
		readout: `${price} CR`,
	};
}

function galaxy(index: number, name: string, price: number): GalaxySpace {
	return {
		index,
		name,
		kind: "galaxy",
		price,
		rents: [25, 50, 100, 200],
		accent: "galaxy",
		readout: `${price} CR`,
	};
}

function card(index: number, name: string, deck: CardDeck): Space {
	return {
		index,
		name,
		deck,
		accent: deck === "anomaly" ? "anomaly" : "transmission",
		readout: deck === "anomaly" ? "EVENT DECK" : "RESOURCE DECK",
		kind: "card",
	};
}

function corner(index: number, name: string, cornerId: CornerId, readout: string): Space {
	const accent =
		cornerId === "earth" ? "earth" : cornerId === "black-hole" ? "black-hole" : "wormhole";
	return { index, name, corner: cornerId, accent, readout, kind: "corner" };
}

/**
 * Canonical clockwise ring order. Rendered coordinates deliberately live in the
 * view layer; these indices are the rules' only geometry.
 */
export const BOARD = [
	corner(0, "Earth", "earth", "+200 CR\nMISSION GRANT"),
	property(1, "Mercury", "inner-rock", 60, [2, 10, 30, 90, 160]),
	property(2, "Venus", "inner-rock", 60, [4, 20, 60, 180, 320]),
	galaxy(3, "Andromeda", 200),
	card(4, "Cosmic Anomaly", "anomaly"),
	property(5, "Mars", "red-frontier", 100, [6, 30, 90, 270, 400]),
	property(6, "Phobos", "red-frontier", 100, [6, 30, 90, 270, 400]),
	corner(7, "Wormhole Alpha", "wormhole-alpha", "WARP 14 → 21"),
	property(8, "Ceres", "asteroid-belt", 120, [8, 40, 100, 300, 450]),
	property(9, "Vesta", "asteroid-belt", 120, [8, 40, 100, 300, 450]),
	galaxy(10, "Whirlpool", 200),
	card(11, "Subspace Transmission", "transmission"),
	property(12, "Jupiter", "jovian-system", 140, [10, 50, 150, 450, 600]),
	property(13, "Europa", "jovian-system", 140, [10, 50, 150, 450, 600]),
	corner(14, "Black Hole", "black-hole", "50 CR FUEL\nDOUBLES"),
	property(15, "Saturn", "ringed-sector", 160, [12, 60, 180, 500, 700]),
	property(16, "Titan", "ringed-sector", 160, [14, 70, 200, 550, 750]),
	galaxy(17, "Sombrero", 250),
	card(18, "Cosmic Anomaly", "anomaly"),
	property(19, "Uranus", "ice-giants", 180, [14, 70, 200, 550, 750]),
	property(20, "Neptune", "ice-giants", 180, [16, 80, 220, 600, 800]),
	corner(21, "Wormhole Beta", "wormhole-beta", "WARP 14 → 7\n+200 CR"),
	property(22, "Pluto", "kuiper-edge", 200, [18, 90, 250, 700, 900]),
	property(23, "Eris", "kuiper-edge", 200, [18, 90, 250, 700, 900]),
	galaxy(24, "Triangulum", 300),
	card(25, "Subspace Transmission", "transmission"),
	property(26, "Orbital Gateway", "home-orbit", 220, [20, 100, 300, 750, 1000]),
	property(27, "The Moon", "home-orbit", 240, [22, 110, 330, 800, 1100]),
] as const satisfies readonly Space[];

export function getSpace(index: number): Space {
	if (!Number.isInteger(index) || index < 0 || index >= BOARD_SIZE) {
		throw new RangeError(`Board index must be an integer from 0 to ${BOARD_SIZE - 1}.`);
	}
	const space = BOARD[index];
	if (!space) throw new RangeError(`Board index ${index} is not configured.`);
	return space;
}
