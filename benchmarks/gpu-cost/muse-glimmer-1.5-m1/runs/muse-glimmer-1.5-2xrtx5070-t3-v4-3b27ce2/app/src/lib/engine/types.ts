export type PlayerCount = 2 | 3 | 4;

export type SpaceKind = "corner" | "property" | "galaxy" | "anomaly" | "subspace";

export type CornerMechanic = "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";

export interface CornerSpace {
	kind: "corner";
	index: number;
	name: string;
	mechanic: CornerMechanic;
	ribbon: string;
}

export interface PropertySpace {
	kind: "property";
	index: number;
	name: string;
	group: string;
	ribbon: string;
	price: number;
	baseRent: number;
}

export interface GalaxySpace {
	kind: "galaxy";
	index: number;
	name: string;
	ribbon: string;
	price: number;
	baseRent: number;
}

export interface CardSpace {
	kind: "anomaly" | "subspace";
	index: number;
	name: string;
	ribbon: string;
}

export type Space = CornerSpace | PropertySpace | GalaxySpace | CardSpace;

export interface Player {
	id: number;
	name: string;
	hull: string;
	color: string;
	position: number;
	credits: number;
	inBlackHole: boolean;
	blackHoleTurns: number;
}

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	turnCount: number;
	/** True once the current player has rolled this turn; reset by endTurn. */
	hasRolled: boolean;
}

export interface WarpInfo {
	from: number;
	to: number;
}

export type EscapeKind = "doubles" | "auto-paid";

export interface RollResult {
	state: GameState;
	dice: [number, number];
	/** Dice steps only (excludes start, includes dice destination). Warp excluded. */
	path: number[];
	earthPayout: boolean;
	warped: WarpInfo | null;
	/** True when this roll newly trapped the player in the Black Hole. */
	trapped: boolean;
	escaped: EscapeKind | null;
	paid: number;
	from: number;
	to: number;
}

export const STARTING_CREDITS = 1500;
export const EARTH_PAYOUT = 200;
export const BLACK_HOLE_ESCAPE_FEE = 50;
export const BOARD_SIZE = 28;
