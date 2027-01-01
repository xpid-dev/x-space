import type { SectorGroup, Space } from "./types";

export const BOARD_SIZE = 28;
export const STARTING_CREDITS = 1500;
export const EARTH_GRANT = 200;
export const FUEL_COST = 50;

export const SECTOR_META: Record<SectorGroup, { label: string; color: string }> = {
	"inner-rock": { label: "Inner Rock", color: "#d97a4a" },
	"red-frontier": { label: "Red Frontier", color: "#e8534a" },
	"asteroid-belt": { label: "Asteroid Belt", color: "#d6a447" },
	"jovian-system": { label: "Jovian System", color: "#f29a4b" },
	"ringed-sector": { label: "Ringed Sector", color: "#3ec9a7" },
	"ice-giants": { label: "Ice Giants", color: "#3cc8f2" },
	"kuiper-edge": { label: "Kuiper Edge", color: "#6f86ff" },
	"home-orbit": { label: "Home Orbit", color: "#c59bff" },
};

/** Rent tiers: base, then 1/2/3 outposts at escalating multiples. */
function rentTiers(price: number): number[] {
	return [
		Math.round(price / 10),
		Math.round(price / 5),
		Math.round(price * 0.3),
		Math.round(price * 0.5),
	];
}

function property(index: number, name: string, group: SectorGroup, price: number): Space {
	return { kind: "property", index, name, group, price, rent: rentTiers(price) };
}

function galaxy(index: number, name: string, price: number): Space {
	return { kind: "galaxy", index, name, price, rent: Math.round(price / 5) };
}

/**
 * Canonical clockwise ring, indices 0-27. Every side of six follows:
 * 2 properties, 1 galaxy, 1 card, 2 properties. Corners at 0/7/14/21.
 * Ring order is a rules invariant; rendered grid coordinates are view-layer.
 */
export const SPACES: readonly Space[] = [
	{ kind: "corner", index: 0, name: "Earth", corner: "earth" },
	property(1, "Mercury", "inner-rock", 60),
	property(2, "Venus", "inner-rock", 80),
	galaxy(3, "Andromeda", 200),
	{ kind: "card", index: 4, name: "Cosmic Anomaly", deck: "anomaly" },
	property(5, "Mars", "red-frontier", 100),
	property(6, "Phobos", "red-frontier", 120),
	{ kind: "corner", index: 7, name: "Wormhole Alpha", corner: "wormhole-alpha" },
	property(8, "Ceres", "asteroid-belt", 140),
	property(9, "Vesta", "asteroid-belt", 160),
	galaxy(10, "Whirlpool", 240),
	{ kind: "card", index: 11, name: "Subspace Transmission", deck: "subspace" },
	property(12, "Jupiter", "jovian-system", 180),
	property(13, "Europa", "jovian-system", 200),
	{ kind: "corner", index: 14, name: "Black Hole", corner: "black-hole" },
	property(15, "Saturn", "ringed-sector", 220),
	property(16, "Titan", "ringed-sector", 240),
	galaxy(17, "Sombrero", 280),
	{ kind: "card", index: 18, name: "Cosmic Anomaly", deck: "anomaly" },
	property(19, "Uranus", "ice-giants", 260),
	property(20, "Neptune", "ice-giants", 280),
	{ kind: "corner", index: 21, name: "Wormhole Beta", corner: "wormhole-beta" },
	property(22, "Pluto", "kuiper-edge", 300),
	property(23, "Eris", "kuiper-edge", 320),
	galaxy(24, "Triangulum", 320),
	{ kind: "card", index: 25, name: "Subspace Transmission", deck: "subspace" },
	property(26, "Orbital Gateway", "home-orbit", 340),
	property(27, "The Moon", "home-orbit", 400),
];
