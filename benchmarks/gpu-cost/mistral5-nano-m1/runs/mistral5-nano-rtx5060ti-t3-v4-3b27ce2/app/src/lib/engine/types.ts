export type PlayerCount = 2 | 3 | 4;
export type Hull = "vanguard" | "cassini" | "helios" | "aegis";
export type Die = 1 | 2 | 3 | 4 | 5 | 6;
export type DicePair = readonly [Die, Die];
export type DiceRoller = () => readonly number[];

export type PlanetGroup =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

export type Accent =
	| PlanetGroup
	| "earth"
	| "wormhole"
	| "black-hole"
	| "galaxy"
	| "anomaly"
	| "subspace";

export interface SpaceBase {
	readonly index: number;
	readonly name: string;
	readonly accent: Accent;
	readonly price: number;
}

export interface RentSchedule {
	readonly base: number;
	readonly outpost1: number;
	readonly outpost2: number;
	readonly outpost3: number;
	readonly starbase: number;
}

export interface PropertySpace extends SpaceBase {
	readonly kind: "property";
	readonly group: PlanetGroup;
	readonly rents: RentSchedule;
}

export interface GalaxySpace extends SpaceBase {
	readonly kind: "galaxy";
	readonly group: "galaxy";
	readonly baseRent: number;
	readonly galaxyRents: readonly [number, number, number, number, number];
}

export interface CardSpace extends SpaceBase {
	readonly kind: "card";
	readonly deck: "anomaly" | "transmission";
}

export type CornerKind = "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";

export interface CornerSpace extends SpaceBase {
	readonly kind: "corner";
	readonly corner: CornerKind;
}

export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

export type BlackHoleStatus =
	| { readonly status: "free" }
	| { readonly status: "trapped"; readonly failedRolls: number };

export interface Player {
	readonly id: number;
	readonly callsign: string;
	readonly hull: Hull;
	readonly livery: string;
	readonly credits: number;
	readonly position: number;
	readonly blackHole: BlackHoleStatus;
}

export type GamePhase = "ready" | "awaiting-end-turn";

export interface GameState {
	readonly players: readonly Player[];
	readonly currentPlayerIndex: number;
	readonly phase: GamePhase;
}

export interface WarpRecord {
	readonly from: number;
	readonly to: number;
	readonly path: readonly number[];
}

/** Transient view handoff; deliberately not part of persistent GameState. */
export interface MoveRecord {
	readonly playerId: number;
	readonly dice: DicePair;
	readonly total: number;
	readonly path: readonly number[];
	readonly finalPosition: number;
	readonly warp?: WarpRecord;
	readonly earthGrants: number;
	readonly captured: boolean;
	readonly blackHoleFailed: boolean;
	readonly fuelSpent: number;
}

export interface RollResult {
	readonly state: GameState;
	readonly move: MoveRecord;
}
