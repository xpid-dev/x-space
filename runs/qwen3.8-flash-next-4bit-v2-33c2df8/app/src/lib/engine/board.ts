/**
 * Static data for the 28-space board and game-wide constants.
 * Pure data — rule logic that reads this lives in `game.ts`.
 *
 * Geometry: the board is an 8×8 CSS grid whose perimeter holds the 28 tiles.
 * `row` is the grid row counted **from the top** (0 = top edge), `col` the
 * column from the left, and every space satisfies
 * `col === 0 || col === 7 || row === 0 || row === 7` (the ring).
 * The clockwise travel ring is:
 *
 *   Earth (7,7) → bottom edge right→left → Wormhole Alpha (7,0)
 *     → left edge bottom→top → Black Hole (0,0)
 *     → top edge left→right → Wormhole Beta (0,7)
 *     → right edge top→bottom → The Moon (6,7) → back to Earth.
 *
 * So travelling `+n` from space index `p` always means `grid[(p + n) % 28]` —
 * no per-segment maths anywhere in the engine or the view.
 */

import type { ColorGroup, GalaxySpace, PropertySpace, Space } from "./types";

/* ---------------------------------- constants ---------------------------------- */

/** Starting balance (Credits) — tuned against rent/price tiers (M2 rebalances). */
export const STARTING_CREDITS = 1500;

/** Credits collected when passing or landing on Earth (space 0). */
export const EARTH_GRANT = 200;

/** Fuel cost to burn your way out of the Event Horizon. */
export const FUEL_ESCAPE_COST = 50;

export const EARTH_INDEX = 0;
export const WORMHOLE_ALPHA = 7;
export const WORMHOLE_BETA = 21;
export const BLACK_HOLE_INDEX = 14;

/**
 * Default crew (Setup lets players rename/recolor/re-sculpt ships from M3 on).
 * Four distinct ship colours so 2–4 tokens on one tile (Earth at the start!)
 * stay visually separable.
 */
export const DEFAULT_CREW = [
	{ name: "REYES", color: "#fb7185", icon: "✦" }, // rose   — Salvage Broker
	{ name: "TANAKA", color: "#38bdf8", icon: "▲" }, // sky    — Fuel Runner
	{ name: "KOVÁCS", color: "#a3e635", icon: "◆" }, // lime   — Ice Miner
	{ name: "OMARA", color: "#c084ee", icon: "✳" }, // orchid — Storm Cartographer
] as const;

/** Accent colours for the card-draw spaces (decks live in cards.ts). */
export const ANOMALY_COLOR = "#e879f9";
export const TRANSMISSION_COLOR = "#60a5fa";

/* ---------------------------------- factories ---------------------------------- */

function prop(
	index: number,
	name: string,
	short: string,
	row: number,
	col: number,
	group: ColorGroup,
	members: readonly number[],
	price: number,
	rentTiers: readonly [number, number, number, number, number],
	color: string,
	flavor: string,
): PropertySpace {
	return {
		index,
		name,
		short,
		type: "property",
		row,
		col,
		color,
		group,
		members,
		price,
		rentTiers,
		flavor,
	};
}

function gate(
	index: number,
	name: string,
	short: string,
	row: number,
	col: number,
	price: number,
	rentTiers: readonly [number, number, number, number],
	flavor: string,
): GalaxySpace {
	return {
		index,
		name,
		short,
		type: "galaxy",
		row,
		col,
		color: "#2dd4bf",
		group: "warp",
		members: [3, 10, 17, 24].filter((i) => i !== index),
		price,
		rentTiers,
		flavor,
	};
}

/* ----------------------------------- the board ---------------------------------- */

/**
 * All 28 spaces, clockwise from Earth. Each edge of the board follows the
 * symmetrical 6-tile rhythm: 2-property pair → Galaxy → Card → 2-property pair.
 * Edge lists below are ordered in travel direction; `row`/`col` pairs are the
 * single grid cell each tile occupies (`row` from the top, `col` from the left).
 */
export const BOARD: readonly Space[] = [
	// — bottom edge, travelling right → left —
	{
		index: 0,
		name: "Earth",
		short: "EARTH",
		type: "corner",
		row: 7,
		col: 7,
		color: "#4ade80",
		flavor: "Start & banking circle — collect the +200 ₡ Mission Grant.",
	},
	prop(
		1,
		"Mercury",
		"MERCURY",
		7,
		6,
		"inner-rock",
		[2],
		60,
		[5, 24, 72, 216, 384],
		"#fbbf24",
		"Scorched innermost rock.",
	),
	prop(
		2,
		"Venus",
		"VENUS",
		7,
		5,
		"inner-rock",
		[1],
		60,
		[5, 24, 72, 216, 384],
		"#fbbf24",
		"Sulphur-cloud hothouse.",
	),
	gate(
		3,
		"Andromeda Galaxy",
		"ANDROMEDA",
		7,
		4,
		150,
		[25, 50, 100, 200],
		"Faint spiral of a billion suns.",
	),
	{
		index: 4,
		name: "Cosmic Anomaly",
		short: "ANOMALY",
		type: "anomaly",
		row: 7,
		col: 3,
		color: ANOMALY_COLOR,
		flavor: "High-variance event card — draw from the Cosmic Anomaly deck.",
	},
	prop(
		5,
		"Mars",
		"MARS",
		7,
		2,
		"red-frontier",
		[6],
		80,
		[10, 44, 132, 396, 704],
		"#fb7185",
		"The rust-red frontier.",
	),
	prop(
		6,
		"Phobos",
		"PHOBOS",
		7,
		1,
		"red-frontier",
		[5],
		80,
		[10, 44, 132, 396, 704],
		"#fb7185",
		"Cracked moon on a doomed orbit.",
	),
	{
		index: 7,
		name: "Wormhole Alpha",
		short: "W-A",
		type: "corner",
		row: 7,
		col: 0,
		color: "#2dd4bf",
		flavor: "Warp gate — a ship landing here warps 14 spaces ahead to Wormhole Beta.",
	},

	// — left edge, travelling bottom → top —
	prop(
		8,
		"Ceres",
		"CERES",
		6,
		0,
		"asteroid-belt",
		[9],
		120,
		[15, 64, 192, 500, 875],
		"#a8a29e",
		"Ice-rich dwarf planet, belt outlier.",
	),
	prop(
		9,
		"Vesta",
		"VESTA",
		5,
		0,
		"asteroid-belt",
		[8],
		120,
		[15, 64, 192, 500, 875],
		"#a8a29e",
		"Bright shard of a protoplanet.",
	),
	gate(
		10,
		"Whirlpool Galaxy",
		"WHIRLPOOL",
		4,
		0,
		150,
		[25, 50, 100, 200],
		"Grand-design spiral M51.",
	),
	{
		index: 11,
		name: "Subspace Transmission",
		short: "RX-1",
		type: "transmission",
		row: 3,
		col: 0,
		color: TRANSMISSION_COLOR,
		flavor: "Subspace bulletin board — draw from the Subspace Transmission deck.",
	},
	prop(
		12,
		"Jupiter",
		"JUPITER",
		2,
		0,
		"jovian",
		[13],
		160,
		[20, 84, 250, 650, 1125],
		"#c084ee",
		"King of planets, storm-bruised.",
	),
	prop(
		13,
		"Europa",
		"EUROPA",
		1,
		0,
		"jovian",
		[12],
		160,
		[20, 84, 250, 650, 1125],
		"#c084ee",
		"Cracked ice shell over a hidden sea.",
	),
	{
		index: 14,
		name: "Black Hole",
		short: "BLK HOLE",
		type: "corner",
		row: 0,
		col: 0,
		color: "#f43f5e",
		flavor: "The Event Horizon — a ship landing here is trapped.",
	},

	// — top edge, travelling left → right —
	prop(
		15,
		"Saturn",
		"SATURN",
		0,
		1,
		"ringed-sector",
		[16],
		190,
		[25, 100, 300, 750, 1300],
		"#34d399",
		"The jewel of the rings.",
	),
	prop(
		16,
		"Titan",
		"TITAN",
		0,
		2,
		"ringed-sector",
		[15],
		190,
		[25, 100, 300, 750, 1300],
		"#34d399",
		"Methane dunes under haze.",
	),
	gate(
		17,
		"Sombrero Galaxy",
		"SOMBRERO",
		0,
		3,
		150,
		[25, 50, 100, 200],
		"Edge-on hat-brim spiral.",
	),
	{
		index: 18,
		name: "Cosmic Anomaly",
		short: "ANOMALY",
		type: "anomaly",
		row: 0,
		col: 4,
		color: ANOMALY_COLOR,
		flavor: "High-variance event card — draw from the Cosmic Anomaly deck.",
	},
	prop(
		19,
		"Pluto",
		"PLUTO",
		0,
		5,
		"kuiper-edge",
		[20],
		220,
		[30, 114, 320, 840, 1440],
		"#818cf8",
		"Dwarf planet at the edge of night.",
	),
	prop(
		20,
		"Eris",
		"ERIS",
		0,
		6,
		"kuiper-edge",
		[19],
		220,
		[30, 114, 320, 840, 1440],
		"#818cf8",
		"Ice dwarf in scattered revolt.",
	),
	{
		index: 21,
		name: "Wormhole Beta",
		short: "W-B",
		type: "corner",
		row: 0,
		col: 7,
		color: "#2dd4bf",
		flavor: "Warp gate — a ship landing here warps 14 spaces ahead to Wormhole Alpha, past Earth.",
	},

	// — right edge, travelling top → bottom (row 1 is just under the Wormhole Beta corner) —
	prop(
		22,
		"Uranus",
		"URANUS",
		1,
		7,
		"ice-giants",
		[23],
		260,
		[35, 128, 380, 950, 1600],
		"#38bdf8",
		"Toppled cyan ice-giant.",
	),
	prop(
		23,
		"Neptune",
		"NEPTUNE",
		2,
		7,
		"ice-giants",
		[22],
		260,
		[35, 128, 380, 950, 1600],
		"#38bdf8",
		"Supersonic storm-king.",
	),
	gate(
		24,
		"Triangulum Galaxy",
		"TRIANGULUM",
		3,
		7,
		150,
		[25, 50, 100, 200],
		"M33, the outer spiral.",
	),
	{
		index: 25,
		name: "Subspace Transmission",
		short: "RX-2",
		type: "transmission",
		row: 4,
		col: 7,
		color: TRANSMISSION_COLOR,
		flavor: "Subspace bulletin board — draw from the Subspace Transmission deck.",
	},
	prop(
		26,
		"Orbital Gateway",
		"GATEWAY",
		5,
		7,
		"home-orbit",
		[27],
		320,
		[45, 160, 450, 1100, 1850],
		"#fde047",
		"Busy spaceport ring — the system docks here.",
	),
	prop(
		27,
		"The Moon",
		"MOON",
		6,
		7,
		"home-orbit",
		[26],
		400,
		[60, 200, 560, 1340, 2250],
		"#fde047",
		"Earth's silver companion — the prime real estate of the solar system.",
	),
];

/** Look up a space by index, wrapping around the ring (e.g. `boardAt(28)` → Earth). */
export function boardAt(index: number): Space {
	return BOARD[((index % 28) + 28) % 28] as Space;
}

/** Look up the perimeter space at grid coordinates (row from bottom, col from left). */
export function spaceAt(row: number, col: number): Space | undefined {
	return BOARD.find((s) => s.row === row && s.col === col);
}
