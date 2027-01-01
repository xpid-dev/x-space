export type PlayerCount = 2 | 3 | 4;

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
	turn: number;
	lastRoll: [number, number] | null;
}

export type SpaceKind = "property" | "galaxy" | "anomaly" | "subspace" | "corner";

export interface PropertySpace {
	index: number;
	kind: "property";
	name: string;
	colorGroup: string;
	price: number;
	rentTiers: [number, number, number, number];
}

export interface GalaxySpace {
	index: number;
	kind: "galaxy";
	name: string;
	price: number;
	rentTiers: [number, number, number, number];
}

/** Card spaces are discriminated by `kind` itself (no duplicate deck field). */
export interface CardSpace {
	index: number;
	kind: "anomaly" | "subspace";
	name: string;
}

export type CornerId = "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";

export interface CornerSpace {
	index: number;
	kind: "corner";
	name: string;
	corner: CornerId;
}

export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

export type RollEvent =
	| { type: "earth-grant" }
	| { type: "warp"; from: 7; to: 21 }
	| { type: "warp"; from: 21; to: 7 }
	| { type: "black-hole-trap" }
	| { type: "black-hole-escape"; method: "doubles" | "fuel-auto" };

export interface RollOutcome {
	state: GameState;
	dice: [number, number];
	/** Every dice-step space in order, then the warp destination if warped. `[]` when trapped and not escaping. */
	path: number[];
	events: RollEvent[];
}

export const STARTING_CREDITS = 1500;
export const EARTH_GRANT = 200;
export const BLACK_HOLE_FUEL_COST = 50;
export const BOARD_SIZE = 28;
export const BLACK_HOLE_INDEX = 14;
