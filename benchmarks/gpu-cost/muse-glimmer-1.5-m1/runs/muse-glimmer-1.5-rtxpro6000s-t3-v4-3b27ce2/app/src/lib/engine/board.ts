import type { Space } from "./types";

type PropertyRow = [name: string, price: number, tiers: [number, number, number, number, number]];

const ROWS: Record<string, PropertyRow[]> = {
	"inner-rock": [
		["Mercury", 60, [6, 12, 24, 36, 50]],
		["Venus", 80, [8, 16, 32, 48, 66]],
	],
	"red-frontier": [
		["Mars", 100, [12, 24, 48, 72, 96]],
		["Phobos", 120, [14, 28, 56, 84, 112]],
	],
	"asteroid-belt": [
		["Ceres", 140, [16, 32, 64, 96, 128]],
		["Vesta", 160, [18, 36, 72, 108, 144]],
	],
	"jovian-system": [
		["Jupiter", 180, [20, 40, 80, 120, 160]],
		["Europa", 200, [22, 44, 88, 132, 176]],
	],
	"ringed-sector": [
		["Saturn", 220, [24, 48, 96, 144, 192]],
		["Titan", 240, [26, 52, 104, 156, 208]],
	],
	"ice-giants": [
		["Uranus", 260, [28, 56, 112, 168, 224]],
		["Neptune", 280, [30, 60, 120, 180, 240]],
	],
	"kuiper-edge": [
		["Pluto", 300, [32, 64, 128, 192, 256]],
		["Eris", 320, [34, 68, 136, 204, 272]],
	],
	"home-orbit": [
		["Orbital Gateway", 340, [36, 72, 144, 216, 288]],
		["The Moon", 360, [40, 80, 160, 240, 320]],
	],
};

const GROUP_NAMES: Record<string, string> = {
	"inner-rock": "Inner Rock",
	"red-frontier": "Red Frontier",
	"asteroid-belt": "Asteroid Belt",
	"jovian-system": "Jovian System",
	"ringed-sector": "Ringed Sector",
	"ice-giants": "Ice Giants",
	"kuiper-edge": "Kuiper Edge",
	"home-orbit": "Home Orbit",
};

function rowAt(groupId: string, slot: number): PropertyRow {
	const row = ROWS[groupId]?.[slot];
	if (!row) throw new Error(`Unknown property slot ${groupId}[${slot}]`);
	return row;
}

function property(index: number, groupId: string, slot: number): Space {
	const row = rowAt(groupId, slot);
	const groupName = GROUP_NAMES[groupId];
	if (!groupName) throw new Error(`Unknown property group ${groupId}`);
	return {
		index,
		name: row[0],
		kind: "property",
		groupId,
		groupName,
		sectorVar: `--sector-${groupId}`,
		price: row[1],
		baseRent: row[2][0],
		rentTiers: row[2],
	};
}

/** 28 spaces, clockwise from Earth (0). Each side: 2 properties, Galaxy, Card, 2 properties. */
export const BOARD: readonly Space[] = [
	{ index: 0, name: "Earth", kind: "corner", corner: "earth" },
	property(1, "inner-rock", 0),
	property(2, "inner-rock", 1),
	{ index: 3, name: "Andromeda", kind: "galaxy" },
	{ index: 4, name: "Cosmic Anomaly", kind: "card", deck: "anomaly" },
	property(5, "red-frontier", 0),
	property(6, "red-frontier", 1),
	{ index: 7, name: "Wormhole Alpha", kind: "corner", corner: "wormhole-alpha" },
	property(8, "asteroid-belt", 0),
	property(9, "asteroid-belt", 1),
	{ index: 10, name: "Whirlpool", kind: "galaxy" },
	{ index: 11, name: "Subspace Transmission", kind: "card", deck: "subspace" },
	property(12, "jovian-system", 0),
	property(13, "jovian-system", 1),
	{ index: 14, name: "Black Hole", kind: "corner", corner: "black-hole" },
	property(15, "ringed-sector", 0),
	property(16, "ringed-sector", 1),
	{ index: 17, name: "Sombrero", kind: "galaxy" },
	{ index: 18, name: "Cosmic Anomaly", kind: "card", deck: "anomaly" },
	property(19, "ice-giants", 0),
	property(20, "ice-giants", 1),
	{ index: 21, name: "Wormhole Beta", kind: "corner", corner: "wormhole-beta" },
	property(22, "kuiper-edge", 0),
	property(23, "kuiper-edge", 1),
	{ index: 24, name: "Triangulum", kind: "galaxy" },
	{ index: 25, name: "Subspace Transmission", kind: "card", deck: "subspace" },
	property(26, "home-orbit", 0),
	property(27, "home-orbit", 1),
];
