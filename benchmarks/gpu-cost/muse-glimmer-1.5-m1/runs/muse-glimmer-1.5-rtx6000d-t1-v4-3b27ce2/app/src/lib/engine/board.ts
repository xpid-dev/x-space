import type { PropertySpace, RentTiers, SectorGroup, Space } from "./types";

/**
 * M1 default economy (spec-silent): prices rise monotonically by pair
 * (60 → 500 CR); rent tiers are simple fractions of price. Milestone 2
 * may rebalance — do not treat these as canonical rule values.
 */
function rentFor(price: number): RentTiers {
	return {
		base: Math.round(price * 0.1),
		outpost1: Math.round(price * 0.3),
		outpost2: Math.round(price * 0.6),
		outpost3: price,
		starbase: Math.round(price * 1.5),
	};
}

function property(
	index: number,
	name: string,
	group: SectorGroup,
	color: string,
	price: number,
): PropertySpace {
	return { index, kind: "property", name, group, color, price, rent: rentFor(price) };
}

/** 28-space clockwise ring from Earth. Geometry is a view-layer concern. */
export const BOARD: readonly Space[] = [
	{ index: 0, kind: "corner", name: "Earth", corner: "earth", color: "var(--corner-earth)" },
	property(1, "Mercury", "inner-rock", "var(--sector-inner-rock)", 60),
	property(2, "Venus", "inner-rock", "var(--sector-inner-rock)", 80),
	{ index: 3, kind: "galaxy", name: "Andromeda", color: "var(--space-galaxy)" },
	{
		index: 4,
		kind: "card",
		name: "Cosmic Anomaly",
		deck: "cosmic-anomaly",
		color: "var(--space-anomaly)",
	},
	property(5, "Mars", "red-frontier", "var(--sector-red-frontier)", 100),
	property(6, "Phobos", "red-frontier", "var(--sector-red-frontier)", 120),
	{
		index: 7,
		kind: "corner",
		name: "Wormhole Alpha",
		corner: "wormhole-alpha",
		color: "var(--corner-wormhole)",
	},
	property(8, "Ceres", "asteroid-belt", "var(--sector-asteroid-belt)", 140),
	property(9, "Vesta", "asteroid-belt", "var(--sector-asteroid-belt)", 160),
	{ index: 10, kind: "galaxy", name: "Whirlpool", color: "var(--space-galaxy)" },
	{
		index: 11,
		kind: "card",
		name: "Subspace Transmission",
		deck: "subspace",
		color: "var(--space-subspace)",
	},
	property(12, "Jupiter", "jovian-system", "var(--sector-jovian-system)", 180),
	property(13, "Europa", "jovian-system", "var(--sector-jovian-system)", 200),
	{
		index: 14,
		kind: "corner",
		name: "Black Hole",
		corner: "black-hole",
		color: "var(--corner-blackhole)",
	},
	property(15, "Saturn", "ringed-sector", "var(--sector-ringed-sector)", 220),
	property(16, "Titan", "ringed-sector", "var(--sector-ringed-sector)", 240),
	{ index: 17, kind: "galaxy", name: "Sombrero", color: "var(--space-galaxy)" },
	{
		index: 18,
		kind: "card",
		name: "Cosmic Anomaly",
		deck: "cosmic-anomaly",
		color: "var(--space-anomaly)",
	},
	property(19, "Uranus", "ice-giants", "var(--sector-ice-giants)", 260),
	property(20, "Neptune", "ice-giants", "var(--sector-ice-giants)", 280),
	{
		index: 21,
		kind: "corner",
		name: "Wormhole Beta",
		corner: "wormhole-beta",
		color: "var(--corner-wormhole)",
	},
	property(22, "Pluto", "kuiper-edge", "var(--sector-kuiper-edge)", 300),
	property(23, "Eris", "kuiper-edge", "var(--sector-kuiper-edge)", 320),
	{ index: 24, kind: "galaxy", name: "Triangulum", color: "var(--space-galaxy)" },
	{
		index: 25,
		kind: "card",
		name: "Subspace Transmission",
		deck: "subspace",
		color: "var(--space-subspace)",
	},
	property(26, "Orbital Gateway", "home-orbit", "var(--sector-home-orbit)", 400),
	property(27, "The Moon", "home-orbit", "var(--sector-home-orbit)", 500),
];
