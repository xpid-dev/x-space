import type { Livery, Space } from "./types";

export const BOARD_SIZE = 28;
export const EARTH_GRANT = 200;
export const BLACK_HOLE_ESCAPE_COST = 50;
export const STARTING_CREDITS = 1500;

export const PLAYER_LIVERIES: readonly Livery[] = [
	{ name: "Vanguard", hull: "vanguard", color: "#4be1ff" },
	{ name: "Cassini", hull: "cassini", color: "#ffb84d" },
	{ name: "Helios", hull: "helios", color: "#4fe3a5" },
	{ name: "Aegis", hull: "aegis", color: "#c59bff" },
] as const;

function prop(index: number, name: string, group: string, price: number): Space {
	const base = Math.round(price * 0.5);
	return {
		index,
		name,
		kind: "property",
		group,
		price,
		rent: [base, base * 2, base * 3, base * 4, base * 6],
	};
}

function galaxy(index: number, name: string): Space {
	return { index, name, kind: "galaxy", price: 200, rent: [75, 200, 350, 500] };
}

export const SPACES: readonly Space[] = [
	{ index: 0, name: "Earth", kind: "corner", corner: "earth" },
	prop(1, "Mercury", "Inner Rock", 60),
	prop(2, "Venus", "Inner Rock", 80),
	galaxy(3, "Andromeda"),
	{ index: 4, name: "Cosmic Anomaly", kind: "card", deck: "anomaly" },
	prop(5, "Mars", "Red Frontier", 100),
	prop(6, "Phobos", "Red Frontier", 120),
	{ index: 7, name: "Wormhole Alpha", kind: "corner", corner: "wormhole-alpha" },
	prop(8, "Ceres", "Asteroid Belt", 140),
	prop(9, "Vesta", "Asteroid Belt", 160),
	galaxy(10, "Whirlpool"),
	{ index: 11, name: "Subspace Transmission", kind: "card", deck: "subspace" },
	prop(12, "Jupiter", "Jovian System", 180),
	prop(13, "Europa", "Jovian System", 200),
	{ index: 14, name: "Black Hole", kind: "corner", corner: "blackhole" },
	prop(15, "Saturn", "Ringed Sector", 220),
	prop(16, "Titan", "Ringed Sector", 240),
	galaxy(17, "Sombrero"),
	{ index: 18, name: "Cosmic Anomaly", kind: "card", deck: "anomaly" },
	prop(19, "Uranus", "Ice Giants", 260),
	prop(20, "Neptune", "Ice Giants", 280),
	{ index: 21, name: "Wormhole Beta", kind: "corner", corner: "wormhole-beta" },
	prop(22, "Pluto", "Kuiper Edge", 300),
	prop(23, "Eris", "Kuiper Edge", 320),
	galaxy(24, "Triangulum"),
	{ index: 25, name: "Subspace Transmission", kind: "card", deck: "subspace" },
	prop(26, "Orbital Gateway", "Home Orbit", 350),
	prop(27, "The Moon", "Home Orbit", 400),
] as const;
