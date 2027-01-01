import type {
	CardSpace,
	CornerSpace,
	GalaxySpace,
	PropertySpace,
	SectorGroup,
	Space,
} from "./types";

/**
 * Board scale (Milestone 1, documented default for Milestone 2 to build on):
 * property prices rise from 60 CR (Mercury) to 400 CR (The Moon) in 20 CR
 * steps, galaxies cost 200–320 CR. Property rent tiers are
 * [15%, 30%, 60%, 100%, 150%] of price (pair bonus / 1–3 outposts),
 * rounded to whole credits. Galaxy rent scales with galaxies owned.
 * Ring order is clockwise from Earth (0): bottom 0–7, left 8–14,
 * top 15–21, right 22–27. Geometry is a view-layer concern.
 */
function property(id: number, name: string, group: SectorGroup, price: number): PropertySpace {
	const pct = [0.15, 0.3, 0.6, 1, 1.5];
	return { kind: "property", id, name, group, price, rent: pct.map((p) => Math.round(price * p)) };
}

function galaxy(id: number, name: string, price: number): GalaxySpace {
	const base = Math.round(price * 0.4);
	return { kind: "galaxy", id, name, price, rent: [base, base * 2, base * 3, base * 4, base * 5] };
}

function card(id: number, deck: CardSpace["deck"]): CardSpace {
	return {
		kind: "card",
		id,
		name: deck === "anomaly" ? "Cosmic Anomaly" : "Subspace Transmission",
		deck,
	};
}

function corner(id: number, corner: CornerSpace["corner"], name: string): CornerSpace {
	return { kind: "corner", id, name, corner };
}

export const SPACES: readonly Space[] = [
	corner(0, "earth", "Earth"),
	property(1, "Mercury", "inner-rock", 60),
	property(2, "Venus", "inner-rock", 80),
	galaxy(3, "Andromeda", 200),
	card(4, "anomaly"),
	property(5, "Mars", "red-frontier", 100),
	property(6, "Phobos", "red-frontier", 120),
	corner(7, "wormhole-alpha", "Wormhole Alpha"),
	property(8, "Ceres", "asteroid-belt", 140),
	property(9, "Vesta", "asteroid-belt", 160),
	galaxy(10, "Whirlpool", 240),
	card(11, "subspace"),
	property(12, "Jupiter", "jovian-system", 180),
	property(13, "Europa", "jovian-system", 200),
	corner(14, "black-hole", "Black Hole"),
	property(15, "Saturn", "ringed-sector", 220),
	property(16, "Titan", "ringed-sector", 240),
	galaxy(17, "Sombrero", 280),
	card(18, "anomaly"),
	property(19, "Uranus", "ice-giants", 260),
	property(20, "Neptune", "ice-giants", 280),
	corner(21, "wormhole-beta", "Wormhole Beta"),
	property(22, "Pluto", "kuiper-edge", 300),
	property(23, "Eris", "kuiper-edge", 320),
	galaxy(24, "Triangulum", 320),
	card(25, "subspace"),
	property(26, "Orbital Gateway", "home-orbit", 340),
	property(27, "The Moon", "home-orbit", 400),
];

export const BOARD_SIZE = SPACES.length;
export const EARTH_GRANT = 200;
export const BLACK_HOLE_ESCAPE_COST = 50;
export const STARTING_CREDITS = 1500;

export function spaceAt(id: number): Space {
	const space = SPACES[id];
	if (!space) throw new RangeError(`No space at index ${id}`);
	return space;
}
