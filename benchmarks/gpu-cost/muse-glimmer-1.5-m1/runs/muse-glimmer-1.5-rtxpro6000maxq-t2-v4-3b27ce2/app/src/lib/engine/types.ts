/** Pure domain types for Space Monopoly. No Svelte or DOM imports. */

export type SectorId =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

export type CornerKind = "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";

export type CardDeck = "anomaly" | "subspace";

/** Common fields every space on the 28-space ring carries. */
export interface SpaceBase {
	index: number;
	name: string;
	kind: "property" | "galaxy" | "card" | "corner";
}

export interface PropertySpace extends SpaceBase {
	kind: "property";
	sectorId: SectorId;
	price: number;
	/** [base, system-bonus (2x pair), outpost tier, starbase tier] placeholders for M2. */
	rentTiers: number[];
}

export interface GalaxySpace extends SpaceBase {
	kind: "galaxy";
	sectorId: "galaxy";
	price: number;
	rentTiers: number[];
}

export interface CardSpace extends SpaceBase {
	kind: "card";
	deck: CardDeck;
}

export interface CornerSpace extends SpaceBase {
	kind: "corner";
	corner: CornerKind;
}

export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

export type HullId = "vanguard" | "cassini" | "helios" | "aegis";

export interface Player {
	id: number;
	name: string;
	hull: HullId;
	livery: string;
	position: number;
	credits: number;
	inBlackHole: boolean;
	blackHoleTurns: number;
}

export type Phase = "awaiting-roll" | "awaiting-end-turn";

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	phase: Phase;
	lastRoll: readonly [number, number] | null;
	/** Dice-step positions taken by the last roll (warp destination excluded). */
	lastPath: number[];
	log: string[];
}

export type DiceRoller = () => readonly [number, number];

export type RollEffect =
	| { type: "earth-grant"; amount: number; via: "pass" | "land" }
	| { type: "warp"; from: number; to: number; earthGrant: boolean }
	| { type: "trapped" }
	| { type: "escaped"; via: "doubles" | "fuel" }
	| { type: "failed-escape" }
	| { type: "fuel-auto-pay"; amount: number };

export interface RollResult {
	state: GameState;
	accepted: boolean;
	dice: readonly [number, number] | null;
	/** Positions stepped through by the dice (warp destination excluded). */
	path: number[];
	effects: RollEffect[];
}

export interface ActionResult {
	state: GameState;
	accepted: boolean;
}

export const EARTH_INDEX = 0;
export const WORMHOLE_ALPHA_INDEX = 7;
export const BLACK_HOLE_INDEX = 14;
export const WORMHOLE_BETA_INDEX = 21;
export const EARTH_GRANT = 200;
export const BLACK_HOLE_FUEL_COST = 50;
export const BLACK_HOLE_AUTO_PAY_ATTEMPT = 3;
export const START_CREDITS = 1500;
export const BOARD_SIZE = 28;
