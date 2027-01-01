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

export interface RentTiers {
	readonly base: number;
	readonly outpost1: number;
	readonly outpost2: number;
	readonly outpost3: number;
	readonly starbase: number;
}

export interface BaseSpace {
	readonly index: number;
	readonly name: string;
	readonly color: string;
}

export interface CornerSpace extends BaseSpace {
	readonly kind: "corner";
	readonly corner: "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";
}

export interface PropertySpace extends BaseSpace {
	readonly kind: "property";
	readonly group: SectorGroup;
	readonly price: number;
	readonly rent: RentTiers;
}

export interface GalaxySpace extends BaseSpace {
	readonly kind: "galaxy";
}

export interface CardSpace extends BaseSpace {
	readonly kind: "card";
	readonly deck: "cosmic-anomaly" | "subspace";
}

export type Space = CornerSpace | PropertySpace | GalaxySpace | CardSpace;

export interface Player {
	readonly id: number;
	readonly name: string;
	readonly hull: HullId;
	readonly color: string;
	readonly position: number;
	readonly credits: number;
	readonly inBlackHole: boolean;
	readonly blackHoleTurns: number;
}

export interface MoveTrace {
	readonly playerIndex: number;
	readonly dice: readonly [number, number];
	readonly from: number;
	/** Every intermediate index stepped through, warp destination last (single step). */
	readonly path: readonly number[];
	readonly landing: number;
	readonly grantedEarth: boolean;
	readonly warpedFrom: number | null;
	/** True when the player was trapped before this roll. */
	readonly trapped: boolean;
	readonly escaped: boolean;
	readonly autoPaid: boolean;
}

export interface GameState {
	readonly players: readonly Player[];
	readonly currentPlayerIndex: number;
	readonly round: number;
	readonly hasRolled: boolean;
	readonly lastRoll: readonly [number, number] | null;
	readonly lastMove: MoveTrace | null;
}

export const BOARD_SIZE = 28;
export const STARTING_CREDITS = 1500;
export const EARTH_GRANT = 200;
export const BLACK_HOLE_FUEL_COST = 50;
export const BLACK_HOLE_MAX_FAILURES = 3;
export const WORMHOLE_DISTANCE = 14;
