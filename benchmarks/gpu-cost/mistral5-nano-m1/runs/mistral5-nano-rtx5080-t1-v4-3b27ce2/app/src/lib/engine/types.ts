export const BOARD_SIZE = 28;
export const WARP_DISTANCE = BOARD_SIZE / 2;
export const STARTING_CREDITS = 1500;
export const EARTH_GRANT = 200;
export const BLACK_HOLE_FUEL_COST = 50;

export type PlayerCount = 2 | 3 | 4;
export type FleetClass = "vanguard" | "cassini" | "helios" | "aegis";
export type DieValue = 1 | 2 | 3 | 4 | 5 | 6;
export type DicePair = readonly [number, number];
export type DiceSource = DicePair | (() => DicePair);

export interface DiceRoll {
	dieA: DieValue;
	dieB: DieValue;
}

export type PlanetSector =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

export type SectorKey =
	| PlanetSector
	| "galaxy"
	| "anomaly"
	| "subspace"
	| "earth"
	| "wormhole"
	| "black-hole";

export type RentSchedule = readonly [number, number, number, number, number];

interface SpaceBase {
	readonly index: number;
	readonly name: string;
	readonly sector: SectorKey;
	readonly price: number;
	readonly rents: readonly number[];
}

export interface PropertySpace extends SpaceBase {
	readonly kind: "property";
	readonly sector: PlanetSector;
	readonly rents: RentSchedule;
}

export interface GalaxySpace extends SpaceBase {
	readonly kind: "galaxy";
	readonly sector: "galaxy";
	readonly rents: RentSchedule;
}

export interface CardSpace extends SpaceBase {
	readonly kind: "card";
	readonly sector: "anomaly" | "subspace";
	readonly deck: "anomaly" | "transmission";
	readonly price: 0;
	readonly rents: readonly [];
}

export interface CornerSpace extends SpaceBase {
	readonly kind: "corner";
	readonly sector: "earth" | "wormhole" | "black-hole";
	readonly corner: "earth" | "alpha" | "black-hole" | "beta";
	readonly price: 0;
	readonly rents: readonly [];
}

export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

export type BlackHoleState =
	| { readonly status: "free" }
	| { readonly status: "trapped"; readonly turns: number };

export interface Player {
	readonly id: number;
	readonly name: string;
	readonly fleet: FleetClass;
	readonly position: number;
	readonly credits: number;
	readonly blackHole: BlackHoleState;
}

export type GamePhase = "awaiting-roll" | "awaiting-end-turn";

export type WarpDirection = "alpha" | "beta";

export interface MovementResult {
	readonly from: number;
	/** Ordinary ring tiles visited before any wormhole effect. */
	readonly path: readonly number[];
	readonly destination: number;
	readonly earthGrants: number;
	readonly warp: WarpDirection | null;
	readonly captured: boolean;
	readonly blocked: boolean;
	readonly escaped: boolean;
}

export interface GameState {
	readonly players: readonly Player[];
	readonly currentPlayerIndex: number;
	readonly lastRoll: DiceRoll | null;
	readonly lastMove: MovementResult | null;
	readonly phase: GamePhase;
}

export type GameActionErrorCode =
	| "invalid-player-count"
	| "invalid-dice"
	| "invalid-phase"
	| "not-trapped"
	| "insufficient-fuel";

export class GameActionError extends Error {
	readonly code: GameActionErrorCode;

	constructor(code: GameActionErrorCode, message: string) {
		super(message);
		this.name = "GameActionError";
		this.code = code;
	}
}
