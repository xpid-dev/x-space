import type {
	CardSpace,
	CornerSpace,
	GalaxySpace,
	MoonSpace,
	PropertySpace,
	SectorGroup,
	Space,
} from "./types";

/**
 * The 28-space clockwise ring. Each side follows a 6-tile rhythm:
 * 2-property pair -> Galaxy -> Card -> 2-property pair, with corners at
 * 0 (Earth), 7 (Wormhole Alpha), 14 (Black Hole) and 21 (Wormhole Beta).
 * Card kinds alternate, starting with Cosmic Anomaly at index 4.
 * Geometry-agnostic: no grid coordinates live here (view-layer concern).
 */

function prop(index: number, name: string, group: SectorGroup, price: number): PropertySpace {
	return { kind: "property", index, name, group, price, rents: rentTiers(price) };
}

function galaxy(index: number, name: string, price: number): GalaxySpace {
	return { kind: "galaxy", index, name, price, rentByCount: [25, 50, 100, 200] };
}

function card(index: number, kind: CardSpace["kind"]): CardSpace {
	return {
		kind,
		index,
		name: kind === "anomaly" ? "Cosmic Anomaly" : "Subspace Transmission",
	};
}

function rentTiers(price: number): number[] {
	return [price / 2, price, (price * 3) / 2, price * 2, (price * 5) / 2];
}

const EARTH: CornerSpace = { kind: "earth", index: 0, name: "Earth" };
const WORMHOLE_ALPHA: CornerSpace = {
	kind: "wormhole",
	index: 7,
	name: "Wormhole Alpha",
	warpTo: 21,
};
const BLACK_HOLE: CornerSpace = { kind: "blackhole", index: 14, name: "Black Hole" };
const WORMHOLE_BETA: CornerSpace = {
	kind: "wormhole",
	index: 21,
	name: "Wormhole Beta",
	warpTo: 7,
};
const MOON: MoonSpace = {
	kind: "moon",
	index: 27,
	name: "The Moon",
	group: "home-orbit",
	price: 400,
	rents: rentTiers(400),
};

export const BOARD: readonly Space[] = [
	EARTH,
	prop(1, "Mercury", "inner-rock", 60),
	prop(2, "Venus", "inner-rock", 80),
	galaxy(3, "Andromeda", 200),
	card(4, "anomaly"),
	prop(5, "Mars", "red-frontier", 100),
	prop(6, "Phobos", "red-frontier", 120),
	WORMHOLE_ALPHA,
	prop(8, "Ceres", "asteroid-belt", 140),
	prop(9, "Vesta", "asteroid-belt", 160),
	galaxy(10, "Whirlpool", 200),
	card(11, "subspace"),
	prop(12, "Jupiter", "jovian-system", 180),
	prop(13, "Europa", "jovian-system", 200),
	BLACK_HOLE,
	prop(15, "Saturn", "ringed-sector", 220),
	prop(16, "Titan", "ringed-sector", 240),
	galaxy(17, "Sombrero", 200),
	card(18, "anomaly"),
	prop(19, "Uranus", "ice-giants", 260),
	prop(20, "Neptune", "ice-giants", 280),
	WORMHOLE_BETA,
	prop(22, "Pluto", "kuiper-edge", 300),
	prop(23, "Eris", "kuiper-edge", 320),
	galaxy(24, "Triangulum", 200),
	card(25, "subspace"),
	prop(26, "Orbital Gateway", "home-orbit", 350),
	MOON,
];
