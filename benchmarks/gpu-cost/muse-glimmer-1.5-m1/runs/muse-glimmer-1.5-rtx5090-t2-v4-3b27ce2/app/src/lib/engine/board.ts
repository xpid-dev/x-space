import type { PropertySpace, SectorGroup, Space } from "./types";

export const BOARD_SIZE = 28;
export const EARTH_INDEX = 0;
export const WORMHOLE_ALPHA_INDEX = 7;
export const BLACK_HOLE_INDEX = 14;
export const WORMHOLE_BETA_INDEX = 21;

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

function rentTiers(price: number): number[] {
	const base = Math.round(price / 2);
	return [base, base * 2, base * 3, base * 5, base * 8];
}

function property(index: number, name: string, price: number, group: SectorGroup): PropertySpace {
	return {
		index,
		kind: "property",
		name,
		price,
		baseRent: Math.round(price / 2),
		rentTiers: rentTiers(price),
		group,
	};
}

function galaxy(index: number, name: string): Space {
	return { index, kind: "galaxy", name, price: 200, baseRent: 100, rentTiers: rentTiers(200) };
}

export const SPACES: readonly Space[] = [
	{ index: 0, kind: "corner", name: "Earth", corner: "earth" },
	property(1, "Mercury", 60, "inner-rock"),
	property(2, "Venus", 80, "inner-rock"),
	galaxy(3, "Andromeda"),
	{ index: 4, kind: "anomaly", name: "Cosmic Anomaly", deck: "Cosmic Anomaly" },
	property(5, "Mars", 100, "red-frontier"),
	property(6, "Phobos", 120, "red-frontier"),
	{ index: 7, kind: "corner", name: "Wormhole Alpha", corner: "wormhole-alpha" },
	property(8, "Ceres", 140, "asteroid-belt"),
	property(9, "Vesta", 160, "asteroid-belt"),
	galaxy(10, "Whirlpool"),
	{ index: 11, kind: "subspace", name: "Subspace Transmission", deck: "Subspace Transmission" },
	property(12, "Jupiter", 180, "jovian-system"),
	property(13, "Europa", 200, "jovian-system"),
	{ index: 14, kind: "corner", name: "Black Hole", corner: "black-hole" },
	property(15, "Saturn", 220, "ringed-sector"),
	property(16, "Titan", 240, "ringed-sector"),
	galaxy(17, "Sombrero"),
	{ index: 18, kind: "anomaly", name: "Cosmic Anomaly", deck: "Cosmic Anomaly" },
	property(19, "Uranus", 260, "ice-giants"),
	property(20, "Neptune", 280, "ice-giants"),
	{ index: 21, kind: "corner", name: "Wormhole Beta", corner: "wormhole-beta" },
	property(22, "Pluto", 300, "kuiper-edge"),
	property(23, "Eris", 320, "kuiper-edge"),
	galaxy(24, "Triangulum"),
	{ index: 25, kind: "subspace", name: "Subspace Transmission", deck: "Subspace Transmission" },
	property(26, "Orbital Gateway", 360, "home-orbit"),
	property(27, "The Moon", 400, "home-orbit"),
];
