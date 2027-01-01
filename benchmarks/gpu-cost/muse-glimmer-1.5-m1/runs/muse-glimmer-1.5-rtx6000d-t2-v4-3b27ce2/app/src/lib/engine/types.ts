export type SectorGroupId =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

export interface BaseSpace {
	/** Canonical ring position, equal to the array position in BOARD. */
	index: number;
	name: string;
	/** CSS custom-property name for the header ribbon, e.g. "--sector-inner-rock". */
	colorToken: string;
}

export interface PropertySpace extends BaseSpace {
	kind: "property";
	group: SectorGroupId;
	price: number;
	/** [base, outpost 1, outpost 2, outpost 3, starbase] */
	rentTiers: readonly [number, number, number, number, number];
}

export interface GalaxySpace extends BaseSpace {
	kind: "galaxy";
	/** Rent by number of galaxies owned: [1, 2, 3, 4]. */
	rentTiers: readonly [number, number, number, number];
}

export interface CardSpace extends BaseSpace {
	kind: "anomaly" | "subspace";
}

export interface CornerSpace extends BaseSpace {
	kind: "go" | "wormhole" | "blackhole";
}

export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

export interface Player {
	id: number;
	name: string;
	credits: number;
	position: number;
	inBlackHole: boolean;
	/** Count of non-double trapped rolls so far (caps attempts, see game.ts). */
	blackHoleTurns: number;
}

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	turnCount: number;
	lastRoll: readonly [number, number] | null;
}

export type GameEvent =
	| { type: "earth-grant"; playerId: number; amount: number }
	| { type: "wormhole"; playerId: number; from: number; to: number }
	| { type: "trapped"; playerId: number }
	| { type: "escaped"; playerId: number; method: "doubles" | "paid" | "auto-paid" };

export interface RollResult {
	state: GameState;
	dice: readonly [number, number];
	/** Dice-step positions only (warp destinations are reported via events). */
	path: readonly number[];
	events: GameEvent[];
}

export const STARTING_CREDITS = 1500;
export const EARTH_GRANT = 200;
export const BLACK_HOLE_ESCAPE_COST = 50;
export const BOARD_SIZE = 28;
export const WORMHOLE_ALPHA = 7;
export const WORMHOLE_BETA = 21;
export const BLACK_HOLE = 14;
