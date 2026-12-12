/**
 * The 28-space, 8×8 perimeter board: geometry, static space data, and the pure
 * maths the UI uses to move and place ship markers.
 *
 * The board is *data-driven*. One traversal rule (start at Earth, travel
 * clockwise around the perimeter) generates both the grid coordinates and the
 * colour groups, so tile geometry can never drift away from the rules the
 * engine applies, and `moveShip()` stays the single source of truth for
 * wrap-around, Wormhole, and Mission Grant behaviour.
 */

import type {
	BuildTier,
	CardSpace,
	CornerSpace,
	GalaxySpace,
	GameLogEntry,
	GameState,
	Movement,
	PropertyGroup,
	PropertySpace,
	Ship,
	Space,
	SpaceKind,
	TileSurface,
} from "./types";

/* -------------------------------------------------------------------------- */
/* Geometry                                                                   */
/* -------------------------------------------------------------------------- */

/** Number of spaces on the board (the 28 perimeter cells of an 8×8 grid). */
export const BOARD_SIZE = 28;
/** Grid pitch of the board: 8 columns × 8 rows of cells. */
export const BOARD_PITCH = 8;
/** Spaces per side, including the corner that side starts from. */
export const SIDE_LENGTH = 7;

export const BOARD_ID = "core-28";

/** Persistence schema version for `localStorage` saves. */
export const ENGINE_SCHEMA_VERSION = 2;

/** Earth (GO). */
export const GO_INDEX = 0;
/** Wormhole Alpha (bottom-left corner). */
export const WORMHOLE_ALPHA_INDEX = 7;
/** Black Hole / Event Horizon (top-left corner, traps trapped ships). */
export const BLACK_HOLE_INDEX = 14;
/** Wormhole Beta (top-right corner). */
export const WORMHOLE_BETA_INDEX = 21;

/** The four Warp Gates. */
export const ANDROMEDA_INDEX = 3;
export const WHIRLPOOL_INDEX = 10;
export const SOMBRERO_INDEX = 17;
export const TRIANGULUM_INDEX = 24;

/** A Warp Gate throws a ship exactly half the board forward. */
export const WORMHOLE_WARP_DISTANCE = 14;

/** How many Outposts a single planet can hold before the Starbase tier. */
export const OUTPOST_LIMIT = 3;

/** How many spaces one colour pair holds (a pair is complete at 2 of 2). */
export const PAIR_SIZE = 2;

/** Full laps of turn order before the richest crew wins by points. */
export const ROUND_CAP = 40;

/** Rules knobs. The UI reads these instead of hard-coding numbers in copy. */
export const MISSION_GRANT = 200;
export const FUEL_ESCAPE_COST = 50;
export const TRAPPED_TURN_LIMIT = 3;
export const STARTING_CREDITS = 1200;
export const DICE_FACES = 6;

/**
 * What the five rent tiers are called, lowest first: bare, 1-3 Outposts, then
 * the pair-unlocked Starbase. `RENT_TIERS[n]` and `buildTier()` index it.
 */
export const BUILD_TIERS: readonly BuildTier[] = [
	"bare",
	"outpost",
	"outpost2",
	"outpost3",
	"starbase",
];

/**
 * The four sides of the board, in clockwise traversal order. `row`/`col` is the
 * 1-8 grid coordinate of the side's corner cell (index `origin`) and
 * `dRow`/`dCol` is the step taken for every space after that corner.
 */
export interface SideGeometry {
	readonly id: "bottom" | "left" | "top" | "right";
	readonly origin: number;
	readonly row: number;
	readonly col: number;
	readonly dRow: number;
	readonly dCol: number;
}

export const SIDES: readonly SideGeometry[] = [
	{ id: "bottom", origin: GO_INDEX, row: 8, col: 8, dRow: 0, dCol: -1 },
	{ id: "left", origin: WORMHOLE_ALPHA_INDEX, row: 8, col: 1, dRow: -1, dCol: 0 },
	{ id: "top", origin: BLACK_HOLE_INDEX, row: 1, col: 1, dRow: 0, dCol: 1 },
	{ id: "right", origin: WORMHOLE_BETA_INDEX, row: 1, col: 8, dRow: 1, dCol: 0 },
];

/** Wraps any integer (including negatives) into a valid space index. */
export function normalise(index: number): number {
	return ((index % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
}

function cellAt(index: number): readonly [number, number] {
	const side = SIDES.find(
		(candidate) => index >= candidate.origin && index < candidate.origin + SIDE_LENGTH,
	);
	if (side === undefined) {
		throw new Error(`Space index ${index} is outside the clockwise traversal of the board.`);
	}
	const offset = index - side.origin;
	return [side.row + side.dRow * offset, side.col + side.dCol * offset];
}

/**
 * Every perimeter cell as `[row, col]`, indexed by space index. Derived from
 * `SIDES`, which is why the rendered grid and the engine cannot disagree.
 */
export const PERIMETER_CELLS: readonly (readonly [number, number])[] = Object.freeze(
	Array.from({ length: BOARD_SIZE }, (_unused, index) => cellAt(index)),
);

/* -------------------------------------------------------------------------- */
/* Colour groups                                                              */
/* -------------------------------------------------------------------------- */

export interface GroupInfo {
	readonly name: string;
	readonly color: string;
	/** 1-4 price tier (Warp Gates and draw piles have no tier). */
	readonly tier: number;
}

export const GROUPS: Readonly<Record<PropertyGroup, GroupInfo>> = Object.freeze({
	innerRock: { name: "Inner Rock", color: "#d9b38c", tier: 1 },
	redFrontier: { name: "Red Frontier", color: "#e2603f", tier: 1 },
	asteroidBelt: { name: "Asteroid Belt", color: "#aeb9c9", tier: 2 },
	jovian: { name: "Jovian System", color: "#f0a63a", tier: 2 },
	ringedSector: { name: "Ringed Sector", color: "#4bc9a6", tier: 3 },
	iceGiants: { name: "Ice Giants", color: "#45c6dd", tier: 3 },
	kuiper: { name: "Kuiper Edge", color: "#b6a4e6", tier: 4 },
	homeOrbit: { name: "Home Orbit", color: "#ff4f9a", tier: 4 },
	warpGates: { name: "Warp Gates", color: "#6f7cff", tier: 0 },
	special: { name: "Deep Space", color: "#8b93a7", tier: 0 },
});

export function groupColor(group: PropertyGroup): string {
	return GROUPS[group].color;
}

export function groupTier(group: PropertyGroup): number {
	return GROUPS[group].tier;
}

/**
 * The other planets in the same colour pair (a pair is two planets, and its Warp
 * Gate belongs to the same group but is never one of its rent partners).
 */
export function pairPartner(index: number): readonly number[] {
	const space = spaceAtWrapped(index);
	if (space.kind !== "planet") return [];
	return BOARD.filter(
		(candidate) =>
			candidate.group === space.group && candidate.kind === "planet" && candidate.index !== index,
	).map((candidate) => candidate.index);
}

/* -------------------------------------------------------------------------- */
/* Spaces                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * What an Outpost costs on a colour pair, keyed by that pair's bare rent. Two
 * identical planets always share a build price, and a Starbase costs exactly
 * four Outposts (see `STARBASE_COST`).
 */
export const OUTPOST_COST: Readonly<Record<number, number>> = Object.freeze({
	4: 50,
	6: 60,
	8: 70,
	10: 90,
	12: 110,
	14: 120,
	16: 150,
	20: 160,
	25: 180,
});

/** What a Starbase costs on a colour pair, keyed by that pair's bare rent. */
export const STARBASE_COST: Readonly<Record<number, number>> = Object.freeze({
	4: 200,
	6: 240,
	8: 280,
	10: 360,
	12: 440,
	14: 480,
	16: 600,
	20: 640,
	25: 720,
});

const SURFACE: Record<SpaceKind, TileSurface> = {
	planet: "planet",
	warpGate: "gate",
	anomaly: "card",
	transmission: "card",
	corner: "corner",
};

/** Builds one space and resolves its grid cell from the traversal rule. */
function space<T extends Space>(
	index: number,
	seed: Omit<T, "index" | "row" | "col" | "surface">,
): T {
	const [row, col] = cellAt(index);
	const built = { ...seed, index, row, col, surface: SURFACE[seed.kind] } as unknown as T;
	return Object.freeze(built);
}

/** A gate warps exactly half the board forward, so its partner is calculable. */
function gatePartner(index: number): number {
	return normalise(index + WORMHOLE_WARP_DISTANCE);
}

function planet(
	index: number,
	name: string,
	group: Exclude<PropertyGroup, "warpGates" | "special">,
	basePrice: number,
	rentTiers: readonly [number, number, number, number, number],
	description = `${GROUPS[group].name} launch site.`,
): PropertySpace {
	return space<PropertySpace>(index, {
		name,
		shortLabel: name.toUpperCase(),
		kind: "planet",
		group,
		color: groupColor(group),
		description,
		basePrice,
		starbaseCost: STARBASE_COST[rentTiers[0]],
		outpostCost: OUTPOST_COST[rentTiers[0]],
		rentTiers,
	});
}

function gate(index: number, name: string): GalaxySpace {
	return space<GalaxySpace>(index, {
		name,
		shortLabel: name.toUpperCase(),
		kind: "warpGate",
		group: "warpGates",
		color: groupColor("warpGates"),
		description: "Warp Gate. Ships that land here jump 14 spaces forward.",
		basePrice: 150,
		rentByCount: [25, 50, 100, 200],
		warpTo: gatePartner(index),
	});
}

function drawPile(index: number, name: string, kind: "anomaly" | "transmission"): CardSpace {
	return space<CardSpace>(index, {
		name,
		shortLabel: kind === "anomaly" ? "ANOMALY" : "TXN",
		kind,
		group: "special",
		color: kind === "anomaly" ? "#a17cf0" : "#39d98a",
		description:
			kind === "anomaly" ? "Cosmic Anomaly draw pile." : "Subspace Transmission draw pile.",
	});
}

function corner(
	index: number,
	name: string,
	shortLabel: string,
	effect: "grant" | "warp" | "blackHole",
	description: string,
	warpTo?: number,
): CornerSpace {
	return space<CornerSpace>(index, {
		name,
		shortLabel,
		kind: "corner",
		group: "special",
		color:
			effect === "grant"
				? GROUPS.homeOrbit.color
				: effect === "warp"
					? GROUPS.warpGates.color
					: "#a17cf0",
		description,
		effect,
		warpTo,
	});
}

/**
 * The board, clockwise from Earth. Every side of the perimeter follows the same
 * rhythm — `2-property pair → Warp Gate → draw pile → 2-property pair` — so each
 * colour pair sits beside its own Warp Gate, and the four corners stand alone.
 *
 * Each side's two pairs are *adjacent* (Mercury/Venus, Mars/Phobos, …) because
 * a complete pair is what doubles rent in the economy rules.
 */
export const BOARD: readonly Space[] = Object.freeze([
	space<CornerSpace>(0, {
		name: "Earth",
		shortLabel: "EARTH",
		kind: "corner",
		group: "special",
		color: GROUPS.homeOrbit.color,
		description: "Mission Grant. Collect +200 CR when passing or landing.",
		effect: "grant",
	}),

	planet(1, "Mercury", "innerRock", 60, [4, 24, 80, 200, 480]),
	planet(2, "Venus", "innerRock", 60, [4, 24, 80, 200, 480]),
	gate(3, "Andromeda"),
	drawPile(4, "Cosmic Anomaly", "anomaly"),
	planet(5, "Mars", "redFrontier", 80, [6, 32, 100, 240, 560]),
	planet(6, "Phobos", "redFrontier", 80, [6, 32, 100, 240, 560]),

	corner(
		7,
		"Wormhole Alpha",
		"WORMHOLE α",
		"warp",
		"Wormhole gate. Warp 14 spaces forward to Wormhole Beta.",
		gatePartner(WORMHOLE_ALPHA_INDEX),
	),

	planet(8, "Ceres", "asteroidBelt", 100, [8, 40, 120, 280, 640]),
	planet(9, "Vesta", "asteroidBelt", 100, [8, 40, 120, 280, 640]),
	gate(10, "Whirlpool"),
	drawPile(11, "Subspace Transmission", "transmission"),
	planet(12, "Jupiter", "jovian", 120, [10, 50, 150, 350, 800]),
	planet(13, "Europa", "jovian", 120, [10, 50, 150, 350, 800]),

	corner(
		14,
		"Black Hole",
		"BLACK HOLE",
		"blackHole",
		"Event Horizon. Trapped ships burn a turn inside it.",
	),

	planet(15, "Saturn", "ringedSector", 140, [12, 60, 180, 420, 920]),
	planet(16, "Titan", "ringedSector", 140, [12, 60, 180, 420, 920]),
	gate(17, "Sombrero"),
	drawPile(18, "Cosmic Anomaly", "anomaly"),
	planet(19, "Uranus", "iceGiants", 140, [14, 70, 200, 460, 1000]),
	planet(20, "Neptune", "iceGiants", 140, [14, 70, 200, 460, 1000]),

	corner(
		21,
		"Wormhole Beta",
		"WORMHOLE β",
		"warp",
		"Wormhole gate. Warp 14 spaces forward to Wormhole Alpha, past Earth.",
		gatePartner(WORMHOLE_BETA_INDEX),
	),

	planet(22, "Pluto", "kuiper", 180, [16, 80, 220, 500, 1100]),
	planet(23, "Eris", "kuiper", 180, [16, 80, 220, 500, 1100]),
	gate(24, "Triangulum"),
	drawPile(25, "Subspace Transmission", "transmission"),
	planet(26, "Orbital Gateway", "homeOrbit", 200, [20, 100, 300, 600, 1400]),
	planet(
		27,
		"The Moon",
		"homeOrbit",
		220,
		[25, 120, 350, 750, 1800],
		"Prime real estate. Rent doubles beside Orbital Gateway.",
	),
]);

/** Rent tiers as words, for the Property Inspector and the liquidation desk. */
export function buildTierName(tier: BuildTier): string {
	switch (tier) {
		case "bare":
			return "Bare";
		case "outpost":
			return "1 Outpost";
		case "outpost2":
			return "2 Outposts";
		case "outpost3":
			return "3 Outposts";
		case "starbase":
			return "Starbase";
	}
}

/** How many turns of history a state keeps (the oldest lines fall off). */
export const LOG_LIMIT = 40;

/** Space at an exact index, or `undefined` when the index is out of range. */
export function spaceAt(index: number): Space | undefined {
	return BOARD.at(index);
}

/** Space at an index, wrapping negatives and full laps the way `moveShip` does. */
export function spaceAtWrapped(index: number): Space {
	const space = BOARD[normalise(index)];
	if (space === undefined) {
		throw new Error(`No board space resolves from index ${index}.`);
	}
	return space;
}

/** Every space in a colour group (two planets plus their Warp Gate, usually). */
export function groupMembers(group: PropertyGroup): readonly Space[] {
	return BOARD.filter((space) => space.group === group);
}

/** The crew that flies under `id`, or `undefined` once it has been wiped. */
export function findShip(state: Pick<GameState, "players">, playerId: string): Ship | undefined {
	return state.players.find((ship) => ship.id === playerId);
}

/**
 * Append one line to the turn log (the newest lines are what the HUD prints
 * first) without ever mutating the state that was handed in.
 */
export function log(
	state: GameState,
	playerId: string,
	message: string,
	pending = false,
): GameState {
	const previous = state.log.at(-1);
	const entry: GameLogEntry = {
		id: (previous?.id ?? 0) + 1,
		playerId: playerId,
		message: message,
		pending: pending,
	};

	return { ...state, log: [...state.log, entry].slice(-LOG_LIMIT) };
}

/** Every line the crew has not answered yet (an offer that is still open). */
export function pendingLog(state: GameState): GameLogEntry[] {
	return state.log.filter((entry) => entry.pending === true);
}

/* -------------------------------------------------------------------------- */
/* Movement maths                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Fly a ship `steps` spaces from `start` — clockwise for a positive `steps`,
 * counter-clockwise for a negative one (that is how "fall back 3 spaces" flies) —
 * and work out everything the route touches:
 *
 * - `hop` lists every space index the ship passes, in the direction travelled,
 *   so the board can animate a step at a time and the tests can count steps;
 * - `wrapped` is true when the route *crosses* Earth's longitude (index 0), and
 *   `position` is where the ship finally stands;
 * - landing exactly on Earth also pays the Mission Grant;
 * - landing on a Warp Gate flings the ship another 14 spaces onward, and that
 *   second leg may cross Earth again (`21 → 7` does; `7 → 21` does not);
 * - the Mission Grant is paid at most once per flight, never once per leg.
 *
 * `start`/`position` are always valid board indices, and `stride`/`backwards`
 * describe the flight in words, which is what `describeFlight()` prints.
 */
export function moveShip(
	state: Pick<GameState, "settings">,
	start: number,
	steps: number,
	countGrant = true,
): Movement {
	const grant = countGrant ? state.settings.missionGrant : 0;
	const liftOff = normalise(start);
	const stride = Math.abs(steps) % BOARD_SIZE;
	const backwards = steps < 0;
	const hop: number[] = [];

	let landed = liftOff;
	let crossed = false;

	if (stride > 0) {
		// Every flown space, in the direction travelled: `26 → 2` (clockwise) and
		// `2 → 26` (counter-clockwise) both cross Earth, and both pay the grant.
		for (let step = 1; step <= stride; step++) {
			hop.push(normalise(liftOff + step * Math.sign(steps)));
		}

		landed = normalise(liftOff + steps);
		crossed = hop.includes(GO_INDEX);
	}

	// A Warp Gate flings the ship half the board further, and that second leg
	// may cross Earth too (`21 → 7` is the leg that does).
	const gate = landed === liftOff ? undefined : spaceAtWrapped(landed);

	if (gate === undefined || gate.warpTo === undefined) {
		return {
			start: liftOff,
			position: landed,
			backwards: backwards,
			stride: stride,
			warpFrom: null,
			warpTo: null,
			wrapped: crossed,
			grant: paidGrant(stride, crossed, landed, grant),
			hop,
		};
	}

	const warpFrom = normalise(landed);
	const warpTo = normalise(gate.warpTo);

	for (let step = 1; step <= WORMHOLE_WARP_DISTANCE; step++) {
		hop.push(normalise(landed + step));
	}

	// The grant is paid for the route as a whole, so a flight that already
	// crossed Earth on the way *to* the gate never collects it again on the way
	// out of it, and a flight that only crosses it on the warp leg still gets it.
	const warpCrossed = hop.slice(stride).includes(GO_INDEX);
	const crossedEarth = crossed || warpCrossed;

	return {
		start: liftOff,
		position: warpTo,
		backwards: backwards,
		stride: stride,
		warpFrom: warpFrom,
		warpTo: warpTo,
		wrapped: crossedEarth,
		grant: paidGrant(stride, crossedEarth, warpTo, grant),
		hop,
	};
}

/** The Mission Grant is paid at most once per flight, never once per leg. */
function paidGrant(stride: number, crossed: boolean, finish: number, grant: number): number {
	if (stride === 0 || (!crossed && finish !== GO_INDEX)) return 0;
	return grant;
}

/**
 * `"Flew 4 spaces to Mars (Sector E3 → F7)."` — the one sentence a flight gets
 * in the event feed and inside a card Dialog. It is built from the flight
 * itself, so the feed, the tooltip and the engine can never disagree about
 * where a ship went, or about how far it had to fly to get there.
 */
export function describeFlight(flight: Movement): string {
	const distance = flight.stride + (flight.warpTo === null ? 0 : WORMHOLE_WARP_DISTANCE);
	const verb = flight.backwards ? "Fell back" : "Flew";

	return `${verb} ${distance} spaces to ${spaceAtWrapped(flight.position).name} (Sector ${sectorAt(
		flight.start,
	)} → ${sectorAt(flight.position)}).`;
}

/** `"E3"` — column letter + row number of the 8×8 cell a space sits in. */
export function sectorAt(index: number): string {
	const space = spaceAtWrapped(index);
	return `${String.fromCharCode(64 + space.col)}${space.row}`;
}
