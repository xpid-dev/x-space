export const BOARD_SIZE = 28;

export type SectorGroup =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

export interface CornerSpace {
	kind: "earth" | "wormhole" | "blackhole";
	index: number;
	name: string;
	/** Wormhole destination (index + 14 mod 28); only for kind === "wormhole". */
	warpTo?: number;
}

export interface PropertySpace {
	kind: "property";
	index: number;
	name: string;
	group: SectorGroup;
	price: number;
	/** Rent tiers: base, 1 outpost, 2 outposts, 3 outposts, starbase. */
	rents: number[];
}

export interface GalaxySpace {
	kind: "galaxy";
	index: number;
	name: string;
	price: number;
	/** Rent by number of galaxies owned: 1, 2, 3, 4. */
	rentByCount: number[];
}

export interface MoonSpace {
	kind: "moon";
	index: number;
	name: string;
	group: SectorGroup;
	price: number;
	/** Rent tiers: base, 1 outpost, 2 outposts, 3 outposts, starbase. */
	rents: number[];
}

export interface CardSpace {
	kind: "anomaly" | "subspace";
	index: number;
	name: string;
}

export type Space = CornerSpace | PropertySpace | GalaxySpace | MoonSpace | CardSpace;

export type HullClass = "Vanguard" | "Cassini" | "Helios" | "Aegis";

export interface Player {
	id: number;
	name: string;
	hull: HullClass;
	livery: string;
	credits: number;
	position: number;
	inBlackHole: boolean;
	blackHoleTurns: number;
}

export type DiceRoll = [number, number];

export interface MoveEvent {
	dice: DiceRoll;
	from: number;
	/** Every intermediate index stepped, including the wormhole entry and warp destination. */
	path: number[];
	warpedFrom: number | null;
	earthBonus: boolean;
	/** Player ends the roll in the Black Hole (landed on 14 or failed an escape roll). */
	trapped: boolean;
	/** Player was trapped at roll start and this roll freed them. */
	escaped: boolean;
}

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	lastRoll: DiceRoll | null;
	lastMove: MoveEvent | null;
	turnCount: number;
	/** True after the active player has rolled; End Turn is required before rolling again. */
	rolledThisTurn: boolean;
}

export type DiceRoller = () => DiceRoll;
