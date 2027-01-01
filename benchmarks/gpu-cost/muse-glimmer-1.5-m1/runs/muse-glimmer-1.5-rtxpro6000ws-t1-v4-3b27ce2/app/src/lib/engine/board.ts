import type { CardSpace, CornerSpace, GalaxySpace, SectorGroup, Space } from "./types";

/** Rent tiers from a base rent: base, 1–3 outposts, starbase — strictly ascending. */
function rentTiers(base: number): [number, number, number, number, number] {
	return [base, base * 3, base * 5, base * 7, base * 15];
}

interface PropertyDef {
	name: string;
	group: SectorGroup;
	price: number;
	baseRent: number;
}

const PROPERTIES: PropertyDef[] = [
	{ name: "Mercury", group: "inner-rock", price: 60, baseRent: 6 },
	{ name: "Venus", group: "inner-rock", price: 80, baseRent: 8 },
	{ name: "Mars", group: "red-frontier", price: 100, baseRent: 10 },
	{ name: "Phobos", group: "red-frontier", price: 120, baseRent: 12 },
	{ name: "Ceres", group: "asteroid-belt", price: 140, baseRent: 14 },
	{ name: "Vesta", group: "asteroid-belt", price: 160, baseRent: 16 },
	{ name: "Jupiter", group: "jovian-system", price: 180, baseRent: 18 },
	{ name: "Europa", group: "jovian-system", price: 200, baseRent: 20 },
	{ name: "Saturn", group: "ringed-sector", price: 220, baseRent: 22 },
	{ name: "Titan", group: "ringed-sector", price: 240, baseRent: 24 },
	{ name: "Uranus", group: "ice-giants", price: 260, baseRent: 26 },
	{ name: "Neptune", group: "ice-giants", price: 280, baseRent: 28 },
	{ name: "Pluto", group: "kuiper-edge", price: 300, baseRent: 30 },
	{ name: "Eris", group: "kuiper-edge", price: 320, baseRent: 32 },
	{ name: "Orbital Gateway", group: "home-orbit", price: 350, baseRent: 36 },
	{ name: "The Moon", group: "home-orbit", price: 400, baseRent: 40 },
];

const GALAXIES: { index: number; name: string; price: number }[] = [
	{ index: 3, name: "Andromeda", price: 200 },
	{ index: 10, name: "Whirlpool", price: 250 },
	{ index: 17, name: "Sombrero", price: 300 },
	{ index: 24, name: "Triangulum", price: 350 },
];

const CARDS: { index: number; name: string; deck: CardSpace["deck"] }[] = [
	{ index: 4, name: "Cosmic Anomaly", deck: "anomaly" },
	{ index: 11, name: "Subspace Transmission", deck: "subspace" },
	{ index: 18, name: "Cosmic Anomaly", deck: "anomaly" },
	{ index: 25, name: "Subspace Transmission", deck: "subspace" },
];

function buildSpaces(): Space[] {
	const spaces: Space[] = new Array<Space>(28);
	const set = (space: Space) => {
		spaces[space.index] = space;
	};

	const corners: CornerSpace[] = [
		{ index: 0, kind: "corner", corner: "earth", name: "Earth" },
		{ index: 7, kind: "corner", corner: "wormhole-alpha", name: "Wormhole Alpha" },
		{ index: 14, kind: "corner", corner: "black-hole", name: "Black Hole" },
		{ index: 21, kind: "corner", corner: "wormhole-beta", name: "Wormhole Beta" },
	];
	for (const corner of corners) set(corner);

	// Each side follows the rhythm: 2 property → galaxy → card → 2 property.
	// Property pairs occupy indices 1,2 / 5,6 / 8,9 / 12,13 / 15,16 / 19,20 / 22,23 / 26,27.
	const pairStarts = [1, 5, 8, 12, 15, 19, 22, 26];
	PROPERTIES.forEach((p, i) => {
		const pairStart = pairStarts[Math.floor(i / 2)];
		if (pairStart === undefined) return;
		set({
			index: pairStart + (i % 2),
			kind: "property",
			name: p.name,
			group: p.group,
			price: p.price,
			rentTiers: rentTiers(p.baseRent),
		});
	});

	for (const galaxy of GALAXIES) {
		const space: GalaxySpace = {
			index: galaxy.index,
			kind: "galaxy",
			name: galaxy.name,
			price: galaxy.price,
			rentByGalaxyCount: [25, 50, 100, 200],
		};
		set(space);
	}

	for (const card of CARDS) {
		const space: CardSpace = {
			index: card.index,
			kind: "card",
			name: card.name,
			deck: card.deck,
		};
		set(space);
	}

	return spaces;
}

/** The canonical 28-space ring, in clockwise order starting at Earth (index 0). */
export const SPACES: readonly Space[] = buildSpaces();

export function spaceAt(index: number): Space {
	if (index % 1 !== 0 || index < 0 || index >= SPACES.length) {
		throw new RangeError(`Space index out of range: ${index}`);
	}
	const space = SPACES[index];
	if (space === undefined) throw new RangeError(`Space index out of range: ${index}`);
	return space;
}
