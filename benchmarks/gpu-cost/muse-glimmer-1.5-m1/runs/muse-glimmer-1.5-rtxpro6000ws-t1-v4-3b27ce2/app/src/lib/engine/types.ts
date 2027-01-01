export type PlayerCount = 2 | 3 | 4;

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

export type CardDeck = "anomaly" | "subspace";

export type WormholeId = "alpha" | "beta";

export interface SpaceBase {
	index: number;
	name: string;
}

export interface CornerSpace extends SpaceBase {
	kind: "corner";
	corner: "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";
}

export interface PropertySpace extends SpaceBase {
	kind: "property";
	group: SectorGroup;
	price: number;
	/** [base, 1 outpost, 2 outposts, 3 outposts, starbase] — strictly ascending. */
	rentTiers: [number, number, number, number, number];
}

export interface GalaxySpace extends SpaceBase {
	kind: "galaxy";
	price: number;
	/** Rent by number of galaxies owned: [1, 2, 3, 4]. */
	rentByGalaxyCount: [number, number, number, number];
}

export interface CardSpace extends SpaceBase {
	kind: "card";
	deck: CardDeck;
}

export type Space = CornerSpace | PropertySpace | GalaxySpace | CardSpace;

export interface Player {
	/** Stable numeric id (0–3), used by the view as data-player-id. */
	id: number;
	name: string;
	hull: HullId;
	color: string;
	position: number;
	credits: number;
	inBlackHole: boolean;
	blackHoleTurns: number;
}

export interface MoveRecord {
	playerId: number;
	dice: [number, number];
	/** Every intermediate ring index stepped on, in order. Empty for a trapped non-move. */
	path: number[];
	from: number;
	to: number;
	/** True when Earth (space 0) was passed or landed on exactly once this move. */
	earthGrant: boolean;
	warp: WormholeId | null;
	/** Landed on the Black Hole (space 14) and became trapped. */
	trapped: boolean;
	/** Freed from the Black Hole by doubles or by auto-pay this roll. */
	escaped: boolean;
	/** Auto-paid 50 CR on the third failed escape roll (no movement). */
	autoPaid: boolean;
}

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	dice: [number, number] | null;
	lastMove: MoveRecord | null;
	/** Once-per-turn guard: set by roll/pay, cleared by endTurn. */
	hasRolled: boolean;
}

export const STARTING_CREDITS = 1500;
export const EARTH_GRANT = 200;
export const BLACK_HOLE_ESCAPE_COST = 50;
export const BOARD_SIZE = 28;
export const BLACK_HOLE_INDEX = 14;
export const WORMHOLE_ALPHA_INDEX = 7;
export const WORMHOLE_BETA_INDEX = 21;
export const EARTH_INDEX = 0;
