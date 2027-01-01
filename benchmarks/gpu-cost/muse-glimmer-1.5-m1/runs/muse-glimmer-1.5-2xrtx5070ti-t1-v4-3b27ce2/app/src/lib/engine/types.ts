export type PlayerCount = 2 | 3 | 4;

export const BOARD_SIZE = 28;
export const STARTING_CREDITS = 1500;
export const EARTH_GRANT = 200;
export const BLACK_HOLE_FUEL_COST = 50;
export const WORMHOLE_JUMP = 14;

export type SectorId =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

export interface PropertySpace {
	index: number;
	kind: "property";
	name: string;
	sector: string;
	sectorId: SectorId;
	price: number;
	/** [base, system-pair, 1 outpost, 2 outposts, 3 outposts/starbase] */
	rentTiers: number[];
}

export interface GalaxySpace {
	index: number;
	kind: "galaxy";
	name: string;
	price: number;
	/** Indexed by galaxy ownership count (1-4, padded). */
	rentTiers: number[];
}

export interface CardSpace {
	index: number;
	kind: "anomaly" | "subspace";
	name: string;
	deck: "anomaly" | "subspace";
}

export interface CornerSpace {
	index: number;
	kind: "earth" | "wormhole" | "blackhole";
	name: string;
	/** Destination for wormhole spaces; absent otherwise. */
	warpTo?: number;
}

export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

export interface Player {
	id: number;
	name: string;
	position: number;
	credits: number;
	inBlackHole: boolean;
	blackHoleTurns: number;
}

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	round: number;
	lastRoll?: [number, number];
}

export type RollEvent =
	| { type: "earth-grant"; amount: number }
	| { type: "warp"; from: number; to: number }
	| { type: "trapped" }
	| { type: "held"; blackHoleTurns: number }
	| { type: "escaped"; via: "doubles" | "fuel"; cost: number };

export interface RollOutcome {
	dice: [number, number];
	/** One entry per tile stepped by the roll, in order. Excludes warp transit. */
	path: number[];
	/** Present only when a wormhole warp fired on landing. */
	warp?: { from: number; to: number };
	events: RollEvent[];
	/** Total credits credited this roll (Earth grants only in M1). */
	payout: number;
}
