import type {
	CardSpace,
	CornerSpace,
	GalaxySpace,
	PropertySpace,
	RentTiers,
	Space,
} from "./types.js";

/** Rent schedule from a base rent: base, pair bonus, then outpost tiers. */
function rentTiers(base: number): RentTiers {
	return [base, base * 2, base * 3, base * 4, base * 6];
}

function property(
	index: number,
	name: string,
	groupId: string,
	groupName: string,
	sectorToken: string,
	price: number,
): PropertySpace {
	return {
		kind: "property",
		name,
		index,
		groupId,
		groupName,
		sectorToken,
		price,
		rentTiers: rentTiers(price / 2),
	};
}

function galaxy(index: number, name: string, price: number): GalaxySpace {
	return { kind: "galaxy", name, index, price, rentTiers: rentTiers(price / 4) };
}

function card(index: number, deck: CardSpace["deck"], name: string): CardSpace {
	return { kind: "card", deck, name, index };
}

function corner(index: number, corner: CornerSpace["corner"], name: string): CornerSpace {
	return { kind: "corner", corner, name, index };
}

/**
 * The fixed 28-space clockwise ring. Ring order and corner indices are rules
 * invariants; rendered grid coordinates are a view-layer concern.
 */
export const BOARD: readonly Space[] = [
	corner(0, "earth", "Earth"),
	property(1, "Mercury", "inner-rock", "Inner Rock", "--sector-inner-rock", 60),
	property(2, "Venus", "inner-rock", "Inner Rock", "--sector-inner-rock", 80),
	galaxy(3, "Andromeda", 200),
	card(4, "anomaly", "Cosmic Anomaly"),
	property(5, "Mars", "red-frontier", "Red Frontier", "--sector-red-frontier", 100),
	property(6, "Phobos", "red-frontier", "Red Frontier", "--sector-red-frontier", 120),
	corner(7, "wormhole-alpha", "Wormhole Alpha"),
	property(8, "Ceres", "asteroid-belt", "Asteroid Belt", "--sector-asteroid-belt", 140),
	property(9, "Vesta", "asteroid-belt", "Asteroid Belt", "--sector-asteroid-belt", 160),
	galaxy(10, "Whirlpool", 300),
	card(11, "subspace", "Subspace Transmission"),
	property(12, "Jupiter", "jovian-system", "Jovian System", "--sector-jovian-system", 180),
	property(13, "Europa", "jovian-system", "Jovian System", "--sector-jovian-system", 200),
	corner(14, "black-hole", "Black Hole"),
	property(15, "Saturn", "ringed-sector", "Ringed Sector", "--sector-ringed-sector", 220),
	property(16, "Titan", "ringed-sector", "Ringed Sector", "--sector-ringed-sector", 240),
	galaxy(17, "Sombrero", 400),
	card(18, "anomaly", "Cosmic Anomaly"),
	property(19, "Uranus", "ice-giants", "Ice Giants", "--sector-ice-giants", 260),
	property(20, "Neptune", "ice-giants", "Ice Giants", "--sector-ice-giants", 280),
	corner(21, "wormhole-beta", "Wormhole Beta"),
	property(22, "Pluto", "kuiper-edge", "Kuiper Edge", "--sector-kuiper-edge", 300),
	property(23, "Eris", "kuiper-edge", "Kuiper Edge", "--sector-kuiper-edge", 320),
	galaxy(24, "Triangulum", 500),
	card(25, "subspace", "Subspace Transmission"),
	property(26, "Orbital Gateway", "home-orbit", "Home Orbit", "--sector-home-orbit", 360),
	property(27, "The Moon", "home-orbit", "Home Orbit", "--sector-home-orbit", 400),
];
