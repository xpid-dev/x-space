import type { Space } from "./types";

/**
 * Canonical clockwise ring, geometry-agnostic: rendered grid coordinates are
 * a view-layer concern (see Board.svelte). Corners are invariants:
 * 0 Earth, 7 Wormhole Alpha, 14 Black Hole, 21 Wormhole Beta, 27 The Moon.
 * Per side: 2-property pair -> Galaxy -> Card -> 2-property pair.
 */
export const BOARD: readonly Space[] = [
	{ kind: "corner", index: 0, name: "Earth", corner: "earth" },
	{
		kind: "property",
		index: 1,
		name: "Mercury",
		group: "inner-rock",
		basePrice: 60,
		rentTiers: [8, 16, 32, 48],
	},
	{
		kind: "property",
		index: 2,
		name: "Venus",
		group: "inner-rock",
		basePrice: 80,
		rentTiers: [10, 20, 40, 60],
	},
	{ kind: "galaxy", index: 3, name: "Andromeda", price: 200, rentTiers: [25, 50, 100, 150] },
	{ kind: "card", index: 4, name: "Cosmic Anomaly", deck: "anomaly" },
	{
		kind: "property",
		index: 5,
		name: "Mars",
		group: "red-frontier",
		basePrice: 120,
		rentTiers: [15, 30, 60, 90],
	},
	{
		kind: "property",
		index: 6,
		name: "Phobos",
		group: "red-frontier",
		basePrice: 140,
		rentTiers: [18, 36, 72, 108],
	},
	{ kind: "corner", index: 7, name: "Wormhole Alpha", corner: "wormhole-alpha" },
	{
		kind: "property",
		index: 8,
		name: "Ceres",
		group: "asteroid-belt",
		basePrice: 160,
		rentTiers: [20, 40, 80, 120],
	},
	{
		kind: "property",
		index: 9,
		name: "Vesta",
		group: "asteroid-belt",
		basePrice: 180,
		rentTiers: [22, 44, 88, 132],
	},
	{ kind: "galaxy", index: 10, name: "Whirlpool", price: 240, rentTiers: [30, 60, 120, 180] },
	{ kind: "card", index: 11, name: "Subspace Transmission", deck: "subspace" },
	{
		kind: "property",
		index: 12,
		name: "Jupiter",
		group: "jovian-system",
		basePrice: 200,
		rentTiers: [25, 50, 100, 150],
	},
	{
		kind: "property",
		index: 13,
		name: "Europa",
		group: "jovian-system",
		basePrice: 220,
		rentTiers: [28, 56, 112, 168],
	},
	{ kind: "corner", index: 14, name: "Black Hole", corner: "black-hole" },
	{
		kind: "property",
		index: 15,
		name: "Saturn",
		group: "ringed-sector",
		basePrice: 240,
		rentTiers: [30, 60, 120, 180],
	},
	{
		kind: "property",
		index: 16,
		name: "Titan",
		group: "ringed-sector",
		basePrice: 260,
		rentTiers: [32, 64, 128, 192],
	},
	{ kind: "galaxy", index: 17, name: "Sombrero", price: 320, rentTiers: [40, 80, 160, 240] },
	{ kind: "card", index: 18, name: "Cosmic Anomaly", deck: "anomaly" },
	{
		kind: "property",
		index: 19,
		name: "Uranus",
		group: "ice-giants",
		basePrice: 280,
		rentTiers: [35, 70, 140, 210],
	},
	{
		kind: "property",
		index: 20,
		name: "Neptune",
		group: "ice-giants",
		basePrice: 300,
		rentTiers: [38, 76, 152, 228],
	},
	{ kind: "corner", index: 21, name: "Wormhole Beta", corner: "wormhole-beta" },
	{
		kind: "property",
		index: 22,
		name: "Pluto",
		group: "kuiper-edge",
		basePrice: 320,
		rentTiers: [40, 80, 160, 240],
	},
	{
		kind: "property",
		index: 23,
		name: "Eris",
		group: "kuiper-edge",
		basePrice: 340,
		rentTiers: [42, 84, 168, 252],
	},
	{ kind: "galaxy", index: 24, name: "Triangulum", price: 400, rentTiers: [50, 100, 200, 300] },
	{ kind: "card", index: 25, name: "Subspace Transmission", deck: "subspace" },
	{
		kind: "property",
		index: 26,
		name: "Orbital Gateway",
		group: "home-orbit",
		basePrice: 360,
		rentTiers: [45, 90, 180, 270],
	},
	{
		kind: "property",
		index: 27,
		name: "The Moon",
		group: "home-orbit",
		basePrice: 400,
		rentTiers: [50, 100, 200, 300],
	},
];

export function spaceAt(index: number): Space {
	const space = BOARD[((index % BOARD.length) + BOARD.length) % BOARD.length];
	if (!space) throw new RangeError(`No space at index ${index}`);
	return space;
}
