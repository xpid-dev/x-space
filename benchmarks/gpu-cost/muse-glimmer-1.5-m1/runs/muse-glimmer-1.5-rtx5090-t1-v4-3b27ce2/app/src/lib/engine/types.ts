/** Pure domain types for Space Monopoly. No Svelte/DOM imports. */

export const BOARD_SIZE = 28;
export const STARTING_CREDITS = 1500;
export const EARTH_GRANT = 200;
export const BLACK_HOLE_FUEL_COST = 50;
export const WORMHOLE_JUMP = 14;
export const BLACK_HOLE_MAX_TURNS = 3;

export type HullId = "vanguard" | "cassini" | "helios" | "aegis";

export type SectorGroup =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

export type CardKind = "anomaly" | "subspace";

export interface CornerSpace {
	kind: "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";
	index: number;
	name: string;
}

export interface PropertySpace {
	kind: "property";
	index: number;
	name: string;
	group: SectorGroup;
	price: number;
	/** Rent for [base, +1 outpost, +2, +3, starbase]. */
	rentTiers: readonly number[];
}

export interface GalaxySpace {
	kind: "galaxy";
	index: number;
	name: string;
	baseRent: number;
}

export interface CardSpace {
	kind: "card";
	index: number;
	name: string;
	cardKind: CardKind;
}

export type Space = CornerSpace | PropertySpace | GalaxySpace | CardSpace;

export interface Player {
	id: number;
	name: string;
	hull: HullId;
	livery: string;
	position: number;
	credits: number;
	inBlackHole: boolean;
	blackHoleTurns: number;
}

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	rolledThisTurn: boolean;
	turnCount: number;
}

/** Default M1 fleet roster, assigned in seat order by createGame. */
export const FLEET_ROSTER: readonly {
	name: string;
	hull: HullId;
	livery: string;
}[] = [
	{ name: "VANGUARD-1", hull: "vanguard", livery: "#4be1ff" },
	{ name: "CASSINI-2", hull: "cassini", livery: "#ffb84d" },
	{ name: "HELIOS-3", hull: "helios", livery: "#4fe3a5" },
	{ name: "AEGIS-4", hull: "aegis", livery: "#ff8fa3" },
];

export type GameEvent =
	| { type: "earth-grant"; playerId: number; amount: number }
	| { type: "warp"; playerId: number; from: number; to: number }
	| { type: "trapped"; playerId: number }
	| { type: "escaped-doubles"; playerId: number }
	| { type: "auto-paid"; playerId: number; amount: number }
	| { type: "stayed-trapped"; playerId: number; turns: number }
	| { type: "landed"; playerId: number; space: number };

export interface RollResult {
	state: GameState;
	/** Empty when the roll was rejected (already rolled this turn). */
	dice: readonly [number, number] | readonly [];
	/**
	 * Tiles the ship steps through, excluding the start tile and including
	 * every intermediate tile and the final resting tile. A wormhole warp is
	 * a single jump segment (entry tile, then destination) — never 14 hops.
	 * Empty when a trapped roll does not move the ship.
	 */
	path: readonly number[];
	events: GameEvent[];
}
