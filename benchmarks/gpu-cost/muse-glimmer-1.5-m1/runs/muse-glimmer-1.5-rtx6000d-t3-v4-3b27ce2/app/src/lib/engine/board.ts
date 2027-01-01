import type { PropertySpace, Space } from "./types";

// Rent tiers are a documented M1 default (rent rules arrive in M2): derived
// deterministically from price as [25%, 50%, 100%, 150%] (rounded to 5 CR).
// This file is the sole source for prices/tiers — components must not duplicate them.
function tiers(price: number): readonly [number, number, number, number] {
	const q = (v: number) => Math.round(v / 5) * 5;
	return [q(price * 0.25), q(price * 0.5), q(price), q(price * 1.5)];
}

function prop(
	index: number,
	name: string,
	sector: string,
	colorToken: string,
	price: number,
): PropertySpace {
	return { kind: "property", index, name, sector, colorToken, price, rentTiers: tiers(price) };
}

function galaxy(index: number, name: string): Extract<Space, { kind: "galaxy" }> {
	return { kind: "galaxy", index, name, price: 200, rentTiers: tiers(200) };
}

// Clockwise ring order from Earth (0). Sides follow prop,prop,galaxy,card,prop,prop.
export const BOARD: readonly Space[] = [
	{ kind: "corner", index: 0, name: "Earth", corner: "earth" },
	prop(1, "Mercury", "Inner Rock", "--sector-inner-rock", 60),
	prop(2, "Venus", "Inner Rock", "--sector-inner-rock", 80),
	galaxy(3, "Andromeda"),
	{ kind: "card", index: 4, name: "Cosmic Anomaly", deck: "anomaly" },
	prop(5, "Mars", "Red Frontier", "--sector-red-frontier", 100),
	prop(6, "Phobos", "Red Frontier", "--sector-red-frontier", 120),
	{ kind: "corner", index: 7, name: "Wormhole Alpha", corner: "wormhole-alpha" },
	prop(8, "Ceres", "Asteroid Belt", "--sector-asteroid-belt", 120),
	prop(9, "Vesta", "Asteroid Belt", "--sector-asteroid-belt", 140),
	galaxy(10, "Whirlpool"),
	{ kind: "card", index: 11, name: "Subspace Transmission", deck: "subspace" },
	prop(12, "Jupiter", "Jovian System", "--sector-jovian-system", 160),
	prop(13, "Europa", "Jovian System", "--sector-jovian-system", 180),
	{ kind: "corner", index: 14, name: "Black Hole", corner: "blackhole" },
	prop(15, "Saturn", "Ringed Sector", "--sector-ringed-sector", 180),
	prop(16, "Titan", "Ringed Sector", "--sector-ringed-sector", 200),
	galaxy(17, "Sombrero"),
	{ kind: "card", index: 18, name: "Cosmic Anomaly", deck: "anomaly" },
	prop(19, "Uranus", "Ice Giants", "--sector-ice-giants", 200),
	prop(20, "Neptune", "Ice Giants", "--sector-ice-giants", 220),
	{ kind: "corner", index: 21, name: "Wormhole Beta", corner: "wormhole-beta" },
	prop(22, "Pluto", "Kuiper Edge", "--sector-kuiper-edge", 220),
	prop(23, "Eris", "Kuiper Edge", "--sector-kuiper-edge", 240),
	galaxy(24, "Triangulum"),
	{ kind: "card", index: 25, name: "Subspace Transmission", deck: "subspace" },
	prop(26, "Orbital Gateway", "Home Orbit", "--sector-home-orbit", 260),
	prop(27, "The Moon", "Home Orbit", "--sector-home-orbit", 300),
];

export function spaceAt(index: number): Space {
	return BOARD[((index % 28) + 28) % 28] as Space;
}
