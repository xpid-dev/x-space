export const BOARD_SIZE = 28;
export const STARTING_CREDITS = 1500;
export const EARTH_GRANT = 200;
export const BLACK_HOLE_FUEL_COST = 50;
export const EARTH_INDEX = 0;
export const WORMHOLE_ALPHA_INDEX = 7;
export const BLACK_HOLE_INDEX = 14;
export const WORMHOLE_BETA_INDEX = 21;

export type HullId = "vanguard" | "cassini" | "helios" | "aegis";

export interface Player {
	id: number;
	name: string;
	hull: HullId;
	color: string;
	position: number;
	credits: number;
	inBlackHole: boolean;
	blackHoleTurns: number;
}

export type CornerKind = "earth" | "wormhole-alpha" | "blackhole" | "wormhole-beta";

export interface CornerSpace {
	kind: "corner";
	index: number;
	name: string;
	corner: CornerKind;
}

export interface PropertySpace {
	kind: "property";
	index: number;
	name: string;
	sector: string;
	colorToken: string;
	price: number;
	rentTiers: readonly [number, number, number, number];
}

export interface GalaxySpace {
	kind: "galaxy";
	index: number;
	name: string;
	price: number;
	rentTiers: readonly [number, number, number, number];
}

export interface CardSpace {
	kind: "card";
	index: number;
	name: string;
	deck: "anomaly" | "subspace";
}

export type Space = CornerSpace | PropertySpace | GalaxySpace | CardSpace;

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	rolledThisTurn: boolean;
	lastRoll: readonly [number, number] | null;
}

export type GameEvent =
	| { type: "earth-grant"; playerId: number }
	| { type: "wormhole-warp"; playerId: number; from: number; to: number }
	| { type: "blackhole-capture"; playerId: number }
	| { type: "blackhole-escape"; playerId: number; method: "doubles" | "paid" }
	| { type: "blackhole-stay"; playerId: number; attempt: number };

export interface RollResult {
	state: GameState;
	dice: readonly [number, number];
	/** Dice steps only: positions entered after each step, pre-warp. Empty when trapped-stay. */
	path: number[];
	events: GameEvent[];
}

export const DEFAULT_FLEET: readonly {
	name: string;
	hull: HullId;
	color: string;
}[] = [
	{ name: "Vanguard-1", hull: "vanguard", color: "#4be1ff" },
	{ name: "Cassini-2", hull: "cassini", color: "#8f7bff" },
	{ name: "Helios-3", hull: "helios", color: "#ffb84d" },
	{ name: "Aegis-4", hull: "aegis", color: "#4fe3a5" },
];
