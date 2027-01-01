export type Hull = "vanguard" | "cassini" | "helios" | "aegis";

export type PropertySpace = {
	index: number;
	name: string;
	kind: "property";
	groupId: string;
	groupName: string;
	/** CSS custom property carrying the sector ribbon colour, e.g. "--sector-inner-rock". */
	sectorVar: string;
	price: number;
	/** Base rent; always equals rentTiers[0]. */
	baseRent: number;
	/** [base, outpost x1, outpost x2, outpost x3, starbase] — strictly increasing. */
	rentTiers: [number, number, number, number, number];
};

export type GalaxySpace = {
	index: number;
	name: string;
	kind: "galaxy";
};

export type CardSpace = {
	index: number;
	name: string;
	kind: "card";
	deck: "anomaly" | "subspace";
};

export type CornerKind = "earth" | "wormhole-alpha" | "wormhole-beta" | "black-hole";

export type CornerSpace = {
	index: number;
	name: string;
	kind: "corner";
	corner: CornerKind;
};

export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

export type Player = {
	id: number;
	name: string;
	hull: Hull;
	/** Livery colour (hex) tinting the ship token and standings row. */
	color: string;
	position: number;
	credits: number;
	inBlackHole: boolean;
	blackHoleTurns: number;
};

export type LastMove = {
	playerId: number;
	from: number;
	to: number;
	/** Normal step-by-step positions (excluding `from`, including the raw landing). Warp jumps are not stepped: `to` may differ from the last path entry when `warpedTo` is set. */
	path: number[];
	rolled: [number, number];
	passedEarth: boolean;
	warpedTo: number | null;
	/** Landed on / remained trapped in the Black Hole. */
	trapped: boolean;
	/** Escaped the Black Hole on this roll (doubles or turn-3 auto-pay). */
	escaped: boolean;
};

export type GameState = {
	players: Player[];
	currentPlayerIndex: number;
	lastRoll: [number, number] | null;
	lastMove: LastMove | null;
};

export const BOARD_SIZE = 28;
export const STARTING_CREDITS = 1500;
export const EARTH_GRANT = 200;
export const BLACK_HOLE_ESCAPE_COST = 50;
export const BLACK_HOLE_MAX_TURNS = 2;
