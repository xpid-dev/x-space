// Pure domain types for Space Monopoly. No Svelte or DOM imports.

export type SectorGroup =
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
	name: string;
	kind: "property";
	group: SectorGroup;
	price: number;
	/** Rent tiers: [base, +1 outpost, +2 outposts, +3 outposts]. */
	rent: readonly [number, number, number, number];
}

export interface GalaxySpace {
	index: number;
	name: string;
	kind: "galaxy";
	price: number;
}

export type CardDeck = "anomaly" | "subspace";

export interface CardSpace {
	index: number;
	name: string;
	kind: "card";
	deck: CardDeck;
}

export type CornerId = "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";

export interface CornerSpace {
	index: number;
	name: string;
	kind: "corner";
	corner: CornerId;
}

export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

export type HullId = "vanguard" | "cassini" | "helios" | "aegis";

export interface Player {
	id: string;
	callsign: string;
	hull: HullId;
	/** Livery hex color. */
	color: string;
	position: number;
	credits: number;
	inBlackHole: boolean;
	/** Trapped rolls already spent (capped at 3; auto-pay attempts each trapped roll once capped). */
	blackHoleTurns: number;
}

export type GamePhase = "awaiting-roll" | "awaiting-end-turn";

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	phase: GamePhase;
}

export type DiceRoll = readonly [number, number];

export type TurnEvent =
	| { type: "dice"; roll: DiceRoll }
	| { type: "passed-earth" }
	| { type: "warp"; from: number; to: number }
	| { type: "black-hole-trapped" }
	| { type: "black-hole-escaped"; method: "doubles" }
	| { type: "black-hole-autopaid" }
	| { type: "black-hole-still-trapped" }
	| { type: "moved"; to: number };

export interface RollResult {
	state: GameState;
	roll: DiceRoll;
	/** Every intermediate ring index stepped, in order; a warp destination is appended as the final step. */
	path: number[];
	events: TurnEvent[];
}

export const STARTING_CREDITS = 1500;
export const EARTH_GRANT = 200;
export const BLACK_HOLE_ESCAPE_COST = 50;
export const BOARD_SIZE = 28;
