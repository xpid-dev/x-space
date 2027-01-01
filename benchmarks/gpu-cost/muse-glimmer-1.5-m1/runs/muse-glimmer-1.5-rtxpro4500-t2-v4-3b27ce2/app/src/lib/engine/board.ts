import type { PropertySpace, SectorId, Space } from "./types";

const tiers = (price: number): PropertySpace["rentTiers"] => [
	Math.round(price / 2),
	price,
	price * 2,
	price * 3,
	price * 5,
];

const property = (
	index: number,
	name: string,
	sectorId: SectorId,
	price: number,
): PropertySpace => ({
	index,
	name,
	kind: "property",
	sectorId,
	price,
	rentTiers: tiers(price),
});

const galaxy = (index: number, name: string): Space => ({
	index,
	name,
	kind: "galaxy",
	price: 200,
});

const card = (index: number, name: string, deck: "anomaly" | "subspace"): Space => ({
	index,
	name,
	kind: "card",
	deck,
	price: null,
});

export const SPACES: readonly Space[] = [
	{ index: 0, name: "Earth", kind: "corner", cornerId: "earth", price: null },
	property(1, "Mercury", "inner-rock", 60),
	property(2, "Venus", "inner-rock", 80),
	galaxy(3, "Andromeda"),
	card(4, "Cosmic Anomaly", "anomaly"),
	property(5, "Mars", "red-frontier", 100),
	property(6, "Phobos", "red-frontier", 120),
	{ index: 7, name: "Wormhole Alpha", kind: "corner", cornerId: "wormhole-alpha", price: null },
	property(8, "Ceres", "asteroid-belt", 140),
	property(9, "Vesta", "asteroid-belt", 160),
	galaxy(10, "Whirlpool"),
	card(11, "Subspace Transmission", "subspace"),
	property(12, "Jupiter", "jovian-system", 200),
	property(13, "Europa", "jovian-system", 240),
	{ index: 14, name: "Black Hole", kind: "corner", cornerId: "black-hole", price: null },
	property(15, "Saturn", "ringed-sector", 260),
	property(16, "Titan", "ringed-sector", 280),
	galaxy(17, "Sombrero"),
	card(18, "Cosmic Anomaly", "anomaly"),
	property(19, "Uranus", "ice-giants", 300),
	property(20, "Neptune", "ice-giants", 320),
	{ index: 21, name: "Wormhole Beta", kind: "corner", cornerId: "wormhole-beta", price: null },
	property(22, "Pluto", "kuiper-edge", 340),
	property(23, "Eris", "kuiper-edge", 360),
	galaxy(24, "Triangulum"),
	card(25, "Subspace Transmission", "subspace"),
	property(26, "Orbital Gateway", "home-orbit", 380),
	property(27, "The Moon", "home-orbit", 400),
];

export const BOARD_SIZE = 28;
export const STARTING_CREDITS = 1500;
export const EARTH_PAYOUT = 200;
export const BLACK_HOLE_ESCAPE_COST = 50;
