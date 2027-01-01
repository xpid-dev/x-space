/**
 * Core domain types for Space Monopoly.
 * Pure TypeScript — no Svelte or DOM imports.
 */

export const BOARD_SIZE = 28;
export const EARTH_INDEX = 0;
export const WORMHOLE_ALPHA_INDEX = 7;
export const BLACK_HOLE_INDEX = 14;
export const WORMHOLE_BETA_INDEX = 21;
export const STARTING_CREDITS = 1500;
export const EARTH_GRANT = 200;
export const FUEL_ESCAPE_COST = 50;
export const MAX_TRAPPED_ATTEMPTS = 3;

export type HullClass = "vanguard" | "cassini" | "helios" | "aegis";

export interface Player {
	readonly id: string;
	readonly callsign: string;
	readonly hull: HullClass;
	readonly livery: string;
	readonly position: number;
	readonly credits: number;
	readonly inBlackHole: boolean;
	readonly blackHoleTurns: number;
}

export type SectorId =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

export interface BaseSpace {
	readonly index: number;
	readonly name: string;
	/** Key selecting the bespoke SVG emblem rendered for this tile. */
	readonly emblem: string;
}

export interface PropertySpace extends BaseSpace {
	readonly kind: "property";
	readonly sectorId: SectorId;
	readonly pairId: string;
	readonly price: number;
	/** Rent by tier: [base, 1 outpost, 2 outposts, 3 outposts, starbase]. */
	readonly rentTiers: readonly [number, number, number, number, number];
}

export interface GalaxySpace extends BaseSpace {
	readonly kind: "galaxy";
	/** M1-only: recorded for M2 rent rules; no rent is charged in M1. */
	readonly price: number;
}

export interface CardSpace extends BaseSpace {
	readonly kind: "card";
	readonly deck: "anomaly" | "subspace";
}

export type CornerId = "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";

export interface CornerSpace extends BaseSpace {
	readonly kind: "corner";
	readonly corner: CornerId;
}

export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

export type LastMoveOutcome =
	| "moved"
	| "captured"
	| "trapped-stay"
	| "escaped-doubles"
	| "escaped-auto-pay"
	| "escaped-manual";

export interface LastMove {
	readonly playerId: string;
	/** Null for non-dice actions (manual fuel escape). */
	readonly dice: readonly [number, number] | null;
	readonly from: number;
	readonly to: number;
	readonly passedEarth: boolean;
	/** Entry wormhole index (7 or 21) when a warp occurred, else null. */
	readonly warpedFrom: number | null;
	/** True when the player is still trapped after this roll. */
	readonly trapped: boolean;
	readonly outcome: LastMoveOutcome;
}

export interface GameState {
	readonly players: readonly Player[];
	readonly currentPlayerIndex: number;
	readonly hasRolled: boolean;
	readonly lastMove: LastMove | null;
}
