import type { CardSpace, CornerSpace, GalaxySpace, PropertySpace, Space } from "./types";
import { BLACK_HOLE_INDEX, EARTH_INDEX, WORMHOLE_ALPHA_INDEX, WORMHOLE_BETA_INDEX } from "./types";

/**
 * Single source of truth for the 28-space ring, in clockwise ring order
 * (0 Earth -> 7 Wormhole Alpha -> 14 Black Hole -> 21 Wormhole Beta -> 27).
 * Geometry-agnostic: rendered coordinates live in the view layer.
 *
 * Each side follows the rhythm: 2-property pair, Galaxy/Card, 2-property pair.
 * Prices and rent tiers are documented M1 defaults (docs/1-overview.md §2
 * names the groups only); rentTiers = [base, system-bonus 2x, outpost, starbase].
 */
function property(
	index: number,
	name: string,
	sectorId: PropertySpace["sectorId"],
	price: number,
): PropertySpace {
	return {
		index,
		name,
		kind: "property",
		sectorId,
		price,
		rentTiers: [Math.round(price / 2), price, Math.round(price * 1.5), price * 2],
	};
}

function galaxy(index: number, name: string): GalaxySpace {
	return {
		index,
		name,
		kind: "galaxy",
		sectorId: "galaxy",
		price: 200,
		rentTiers: [100, 200, 300, 400],
	};
}

function card(index: number, name: string, deck: CardSpace["deck"]): CardSpace {
	return { index, name, kind: "card", deck };
}

function corner(index: number, name: string, corner: CornerSpace["corner"]): CornerSpace {
	return { index, name, kind: "corner", corner };
}

export const BOARD: readonly Space[] = [
	// Bottom side: Earth -> Wormhole Alpha
	corner(EARTH_INDEX, "Earth", "earth"),
	property(1, "Mercury", "inner-rock", 60),
	property(2, "Venus", "inner-rock", 80),
	galaxy(3, "Andromeda"),
	card(4, "Cosmic Anomaly", "anomaly"),
	property(5, "Mars", "red-frontier", 100),
	property(6, "Phobos", "red-frontier", 120),
	corner(WORMHOLE_ALPHA_INDEX, "Wormhole Alpha", "wormhole-alpha"),
	// Left side: Wormhole Alpha -> Black Hole
	property(8, "Ceres", "asteroid-belt", 140),
	property(9, "Vesta", "asteroid-belt", 160),
	galaxy(10, "Whirlpool"),
	card(11, "Subspace Transmission", "subspace"),
	property(12, "Jupiter", "jovian-system", 180),
	property(13, "Europa", "jovian-system", 200),
	corner(BLACK_HOLE_INDEX, "Black Hole", "black-hole"),
	// Top side: Black Hole -> Wormhole Beta
	property(15, "Saturn", "ringed-sector", 220),
	property(16, "Titan", "ringed-sector", 240),
	galaxy(17, "Sombrero"),
	card(18, "Cosmic Anomaly", "anomaly"),
	property(19, "Uranus", "ice-giants", 260),
	property(20, "Neptune", "ice-giants", 280),
	corner(WORMHOLE_BETA_INDEX, "Wormhole Beta", "wormhole-beta"),
	// Right side: Wormhole Beta -> Earth
	property(22, "Pluto", "kuiper-edge", 300),
	property(23, "Eris", "kuiper-edge", 320),
	galaxy(24, "Triangulum"),
	card(25, "Subspace Transmission", "subspace"),
	property(26, "Orbital Gateway", "home-orbit", 350),
	property(27, "The Moon", "home-orbit", 400),
];
