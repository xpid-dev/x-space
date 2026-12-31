import type { CardSpace, CornerSpace, GalaxySpace, PropertySpace, Space } from "./types";

export const BOARD_SIZE = 28;
export const EARTH_GRANT = 200;
export const BLACK_HOLE_FUEL_COST = 50;
export const WORMHOLE_JUMP = 14;

type RentTiers = readonly [number, number, number, number];
type PropertyGroup = PropertySpace["colorGroup"];

function property(
	position: number,
	name: string,
	colorGroup: PropertyGroup,
	color: string,
	price: number,
	rentTiers: RentTiers,
	emblem: PropertySpace["emblem"] = "planet",
): PropertySpace {
	return {
		kind: "property",
		position,
		name,
		colorGroup,
		color,
		emblem,
		price,
		rentTiers,
		readout: `${price} CR · BASE RENT ${rentTiers[0]} CR`,
	};
}

function galaxy(position: number, name: string, price: number, rentTiers: RentTiers): GalaxySpace {
	return {
		kind: "galaxy",
		position,
		name,
		colorGroup: "galaxy",
		color: "var(--space-galaxy)",
		emblem: "galaxy",
		price,
		rentTiers,
		readout: `${price} CR · GATE RENT ${rentTiers[0]} CR`,
	};
}

function card(position: number, deck: CardSpace["deck"]): CardSpace {
	const anomaly = deck === "anomaly";
	return {
		kind: "card",
		position,
		name: anomaly ? "Cosmic Anomaly" : "Subspace Transmission",
		colorGroup: anomaly ? "anomaly" : "subspace",
		color: anomaly ? "var(--space-anomaly)" : "var(--space-subspace)",
		emblem: anomaly ? "anomaly" : "transmission",
		deck,
		price: 0,
		rentTiers: [],
		readout: anomaly ? "ANOMALY DECK" : "TELEMETRY DECK",
	};
}

function corner(
	position: number,
	name: string,
	colorGroup: CornerSpace["colorGroup"],
	color: string,
	emblem: CornerSpace["emblem"],
	mechanic: CornerSpace["mechanic"],
	readout: string,
): CornerSpace {
	return {
		kind: "corner",
		position,
		name,
		colorGroup,
		color,
		emblem,
		mechanic,
		price: 0,
		rentTiers: [],
		readout,
	};
}

/** Canonical clockwise ring. Render coordinates deliberately do not live here. */
export const BOARD = [
	corner(
		0,
		"Earth (GO)",
		"earth",
		"var(--corner-earth)",
		"earth",
		"earth",
		`+${EARTH_GRANT} CR MISSION GRANT`,
	),
	property(1, "Mercury", "inner-rock", "var(--sector-inner-rock)", 60, [6, 12, 20, 30]),
	property(2, "Venus", "inner-rock", "var(--sector-inner-rock)", 60, [6, 12, 20, 30]),
	galaxy(3, "Andromeda", 200, [20, 40, 80, 120]),
	card(4, "anomaly"),
	property(5, "Mars", "red-frontier", "var(--sector-red-frontier)", 120, [12, 24, 40, 60]),
	property(6, "Phobos", "red-frontier", "var(--sector-red-frontier)", 120, [12, 24, 40, 60]),
	corner(
		7,
		"Wormhole Alpha",
		"wormhole",
		"var(--corner-wormhole)",
		"wormhole",
		"wormholeAlpha",
		`WARP +${WORMHOLE_JUMP} · TO BETA`,
	),
	property(8, "Ceres", "asteroid-belt", "var(--sector-asteroid-belt)", 180, [18, 36, 60, 90]),
	property(9, "Vesta", "asteroid-belt", "var(--sector-asteroid-belt)", 180, [18, 36, 60, 90]),
	galaxy(10, "Whirlpool", 240, [24, 48, 96, 144]),
	card(11, "transmission"),
	property(12, "Jupiter", "jovian-system", "var(--sector-jovian-system)", 260, [26, 52, 80, 120]),
	property(13, "Europa", "jovian-system", "var(--sector-jovian-system)", 260, [26, 52, 80, 120]),
	corner(
		14,
		"Black Hole",
		"black-hole",
		"var(--corner-blackhole)",
		"black-hole",
		"blackHole",
		`${BLACK_HOLE_FUEL_COST} CR THRUSTER FUEL`,
	),
	property(15, "Saturn", "ringed-sector", "var(--sector-ringed-sector)", 320, [32, 64, 100, 150]),
	property(16, "Titan", "ringed-sector", "var(--sector-ringed-sector)", 320, [32, 64, 100, 150]),
	galaxy(17, "Sombrero", 280, [28, 56, 112, 168]),
	card(18, "anomaly"),
	property(19, "Uranus", "ice-giants", "var(--sector-ice-giants)", 360, [36, 72, 110, 165]),
	property(20, "Neptune", "ice-giants", "var(--sector-ice-giants)", 360, [36, 72, 110, 165]),
	corner(
		21,
		"Wormhole Beta",
		"wormhole",
		"var(--corner-wormhole)",
		"wormhole",
		"wormholeBeta",
		`WARP +${WORMHOLE_JUMP} · EARTH GRANT`,
	),
	property(22, "Pluto", "kuiper-edge", "var(--sector-kuiper-edge)", 420, [42, 84, 130, 195]),
	property(23, "Eris", "kuiper-edge", "var(--sector-kuiper-edge)", 420, [42, 84, 130, 195]),
	galaxy(24, "Triangulum", 320, [32, 64, 128, 192]),
	card(25, "transmission"),
	property(
		26,
		"Orbital Gateway",
		"home-orbit",
		"var(--sector-home-orbit)",
		500,
		[50, 100, 160, 240],
		"gateway",
	),
	property(
		27,
		"The Moon",
		"home-orbit",
		"var(--sector-home-orbit)",
		500,
		[50, 100, 160, 240],
		"moon",
	),
] as const satisfies readonly Space[];

export function getSpace(position: number): Space {
	if (!Number.isInteger(position) || position < 0 || position >= BOARD_SIZE) {
		throw new RangeError(`Unknown board position: ${position}`);
	}
	const space = BOARD[position];
	if (!space) throw new RangeError(`Missing board position: ${position}`);
	return space;
}

export function isWormhole(position: number): position is 7 | 21 {
	return position === 7 || position === 21;
}
