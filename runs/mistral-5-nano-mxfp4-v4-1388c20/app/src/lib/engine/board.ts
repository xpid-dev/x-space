import { EARTH_GRANT, FUEL_COST, WORMHOLE_DISTANCE } from "./rules";
import type { BoardSpace, CardKind, CornerKind, PropertyGroup, PropertySpace } from "./types";

function property(
	index: number,
	name: string,
	group: PropertyGroup,
	basePrice: number,
	rentTiers: readonly number[],
): PropertySpace {
	return {
		index,
		name,
		shortName: name,
		kind: "property",
		group,
		colorGroup: group,
		basePrice,
		rentTiers,
	};
}

function galaxy(index: number, name: string, basePrice: number, rentTiers: readonly number[]) {
	return {
		index,
		name,
		shortName: name,
		kind: "galaxy" as const,
		colorGroup: "galaxy" as const,
		basePrice,
		rentTiers,
	};
}

function card(index: number, name: string, cardType: CardKind, mechanic: string) {
	return {
		index,
		name,
		shortName: name === "Cosmic Anomaly" ? "Anomaly" : "Transmission",
		kind: "card" as const,
		cardType,
		colorGroup: cardType === "cosmic-anomaly" ? ("anomaly" as const) : ("transmission" as const),
		basePrice: 0,
		rentTiers: [],
		mechanic,
	};
}

function corner(index: number, name: string, cornerKind: CornerKind, mechanic: string) {
	return {
		index,
		name,
		shortName: name,
		kind: "corner" as const,
		corner: cornerKind,
		colorGroup: null,
		basePrice: 0,
		rentTiers: [],
		mechanic,
	};
}

export const BOARD = [
	corner(0, "Earth", "earth", `Mission Grant · collect ${EARTH_GRANT} CR when passing or landing`),
	property(1, "Mercury", "inner-rock", 60, [4, 8, 12, 16, 20]),
	property(2, "Venus", "inner-rock", 60, [4, 8, 12, 16, 20]),
	galaxy(3, "Andromeda", 250, [25, 50, 100, 200]),
	card(4, "Cosmic Anomaly", "cosmic-anomaly", "Draw a high-variance event card"),
	property(5, "Mars", "red-frontier", 100, [6, 12, 18, 24, 30]),
	property(6, "Phobos", "red-frontier", 100, [6, 12, 18, 24, 30]),
	corner(
		7,
		"Wormhole Alpha",
		"wormhole-alpha",
		`Warp forward ${WORMHOLE_DISTANCE} spaces to Wormhole Beta`,
	),
	property(8, "Ceres", "asteroid-belt", 140, [8, 16, 24, 32, 40]),
	property(9, "Vesta", "asteroid-belt", 140, [8, 16, 24, 32, 40]),
	galaxy(10, "Whirlpool", 300, [30, 60, 120, 240]),
	card(11, "Subspace Transmission", "subspace-transmission", "Draw a resource or repair card"),
	property(12, "Jupiter", "jovian-system", 180, [10, 20, 30, 40, 50]),
	property(13, "Europa", "jovian-system", 180, [10, 20, 30, 40, 50]),
	corner(
		14,
		"Black Hole",
		"black-hole",
		`Event Horizon · roll doubles or pay ${FUEL_COST} CR fuel`,
	),
	property(15, "Saturn", "ringed-sector", 220, [12, 24, 36, 48, 60]),
	property(16, "Titan", "ringed-sector", 220, [12, 24, 36, 48, 60]),
	galaxy(17, "Sombrero", 350, [35, 70, 140, 280]),
	card(18, "Cosmic Anomaly", "cosmic-anomaly", "Draw a high-variance event card"),
	property(19, "Uranus", "ice-giants", 260, [14, 28, 42, 56, 70]),
	property(20, "Neptune", "ice-giants", 260, [14, 28, 42, 56, 70]),
	corner(
		21,
		"Wormhole Beta",
		"wormhole-beta",
		`Warp forward ${WORMHOLE_DISTANCE} spaces to Wormhole Alpha and collect ${EARTH_GRANT} CR`,
	),
	property(22, "Pluto", "kuiper-edge", 300, [16, 32, 48, 64, 80]),
	property(23, "Eris", "kuiper-edge", 300, [16, 32, 48, 64, 80]),
	galaxy(24, "Triangulum", 400, [40, 80, 160, 320]),
	card(25, "Subspace Transmission", "subspace-transmission", "Draw a resource or repair card"),
	property(26, "Orbital Gateway", "home-orbit", 400, [20, 40, 60, 80, 100]),
	property(27, "The Moon", "home-orbit", 400, [20, 40, 60, 80, 100]),
] as const satisfies readonly BoardSpace[];

export {
	BLACK_HOLE_INDEX,
	BOARD_SIZE,
	EARTH_INDEX,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
} from "./rules";
