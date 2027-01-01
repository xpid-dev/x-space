import type { PropertySpace, SectorGroupId, Space } from "./types";

function property(index: number, name: string, group: SectorGroupId, price: number): PropertySpace {
	const base = price / 2;
	return {
		index,
		name,
		kind: "property",
		group,
		price,
		colorToken: `--sector-${group}`,
		rentTiers: [base, base * 2, base * 3, base * 4, base * 5],
	};
}

function galaxy(index: number, name: string): Space {
	return {
		index,
		name,
		kind: "galaxy",
		colorToken: "--space-galaxy",
		rentTiers: [25, 50, 100, 200],
	};
}

function card(index: number, kind: "anomaly" | "subspace", name: string): Space {
	return {
		index,
		name,
		kind,
		colorToken: kind === "anomaly" ? "--space-anomaly" : "--space-subspace",
	};
}

/**
 * The 28-space clockwise ring. Each side follows the rhythm
 * 2-property pair -> Galaxy -> Card -> 2-property pair.
 * Corners: 0 Earth, 7 Wormhole Alpha, 14 Black Hole, 21 Wormhole Beta.
 */
export const BOARD: readonly Space[] = [
	{ index: 0, name: "Earth", kind: "go", colorToken: "--corner-earth" },
	property(1, "Mercury", "inner-rock", 60),
	property(2, "Venus", "inner-rock", 80),
	galaxy(3, "Andromeda"),
	card(4, "anomaly", "Cosmic Anomaly"),
	property(5, "Mars", "red-frontier", 100),
	property(6, "Phobos", "red-frontier", 120),
	{ index: 7, name: "Wormhole Alpha", kind: "wormhole", colorToken: "--corner-wormhole" },
	property(8, "Ceres", "asteroid-belt", 140),
	property(9, "Vesta", "asteroid-belt", 160),
	galaxy(10, "Whirlpool"),
	card(11, "subspace", "Subspace Transmission"),
	property(12, "Jupiter", "jovian-system", 180),
	property(13, "Europa", "jovian-system", 200),
	{ index: 14, name: "Black Hole", kind: "blackhole", colorToken: "--corner-blackhole" },
	property(15, "Saturn", "ringed-sector", 220),
	property(16, "Titan", "ringed-sector", 240),
	galaxy(17, "Sombrero"),
	card(18, "anomaly", "Cosmic Anomaly"),
	property(19, "Uranus", "ice-giants", 260),
	property(20, "Neptune", "ice-giants", 280),
	{ index: 21, name: "Wormhole Beta", kind: "wormhole", colorToken: "--corner-wormhole" },
	property(22, "Pluto", "kuiper-edge", 300),
	property(23, "Eris", "kuiper-edge", 320),
	galaxy(24, "Triangulum"),
	card(25, "subspace", "Subspace Transmission"),
	property(26, "Orbital Gateway", "home-orbit", 350),
	property(27, "The Moon", "home-orbit", 400),
];
