import type { SectorId, Space } from "./types";

const rent = (base: number): readonly number[] => [
	Math.round(base * 0.1),
	base,
	base * 3,
	base * 8,
	base * 12,
	base * 15,
];

const property = (index: number, name: string, sector: SectorId, price: number): Space => ({
	index,
	name,
	type: "property",
	sector,
	accent: `var(--sector-${sector})`,
	price,
	rent: rent(price),
});

const galaxy = (index: number, name: string, price: number): Space => ({
	index,
	name,
	type: "galaxy",
	accent: "var(--space-galaxy)",
	price,
	rent: rent(price),
});

const card = (index: number, name: string, deck: "anomaly" | "subspace"): Space => ({
	index,
	name,
	type: "card",
	deck,
	accent: deck === "anomaly" ? "var(--space-anomaly)" : "var(--space-subspace)",
	price: 0,
	rent: [0],
});

const corner = (
	index: number,
	name: string,
	corner: "earth" | "alpha" | "black-hole" | "beta",
): Space => ({
	index,
	name,
	type: "corner",
	corner,
	accent:
		corner === "earth"
			? "var(--corner-earth)"
			: corner === "black-hole"
				? "var(--corner-blackhole)"
				: "var(--corner-wormhole)",
	price: 0,
	rent: [0],
});

/** Canonical clockwise ring. Rendered coordinates deliberately live in the view. */
export const BOARD: readonly Space[] = [
	corner(0, "Earth", "earth"),
	property(1, "Mercury", "inner-rock", 60),
	property(2, "Venus", "inner-rock", 60),
	galaxy(3, "Andromeda", 100),
	card(4, "Cosmic Anomaly", "anomaly"),
	property(5, "Mars", "red-frontier", 100),
	property(6, "Phobos", "red-frontier", 100),
	corner(7, "Wormhole Alpha", "alpha"),
	property(8, "Ceres", "asteroid-belt", 120),
	property(9, "Vesta", "asteroid-belt", 120),
	galaxy(10, "Whirlpool", 140),
	card(11, "Subspace Transmission", "subspace"),
	property(12, "Jupiter", "jovian-system", 140),
	property(13, "Europa", "jovian-system", 160),
	corner(14, "Black Hole", "black-hole"),
	property(15, "Saturn", "ringed-sector", 180),
	property(16, "Titan", "ringed-sector", 180),
	galaxy(17, "Sombrero", 180),
	card(18, "Cosmic Anomaly", "anomaly"),
	property(19, "Uranus", "ice-giants", 220),
	property(20, "Neptune", "ice-giants", 220),
	corner(21, "Wormhole Beta", "beta"),
	property(22, "Pluto", "kuiper-edge", 240),
	property(23, "Eris", "kuiper-edge", 260),
	galaxy(24, "Triangulum", 260),
	card(25, "Subspace Transmission", "subspace"),
	property(26, "Orbital Gateway", "home-orbit", 300),
	property(27, "The Moon", "home-orbit", 320),
];

export function spaceAt(index: number): Space {
	const space = BOARD[index];
	if (!space) throw new Error(`Unknown board space: ${index}`);
	return space;
}
