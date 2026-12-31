/**
 * Core domain types for the Space Monopoly headless engine.
 *
 * Pure TypeScript — zero Svelte/DOM/browser imports (docs/ENGINEERING.md §1).
 * All state is immutable: transitions build fresh objects and never mutate
 * their input.
 */

/** A single six-sided die face. */
export type DieFace = 1 | 2 | 3 | 4 | 5 | 6;

/** Injectable dice source. Returns two die faces per call. */
export type DiceRng = () => readonly [DieFace, DieFace];

/** The 8 planetary sector identities (color groups). */
export type SectorGroup =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

/** Card deck identity for transmission spaces. */
export type CardDeck = "anomaly" | "subspace";

/** The four corner specials of the 28-space ring. */
export type CornerKind = "earth" | "wormhole-alpha" | "blackhole" | "wormhole-beta";

export type SpaceKind = "corner" | "property" | "galaxy" | "card";

interface SpaceCommon {
	/** Canonical position on the clockwise ring, 0–27. */
	readonly index: number;
	readonly name: string;
}

/**
 * Rent tiers: [base, 1 outpost, 2 outposts, 3 outposts, starbase].
 * Data-only in Milestone 1 — the economy lands in Milestone 2.
 */
export type RentTiers = readonly [number, number, number, number, number];

export interface PropertySpace extends SpaceCommon {
	readonly kind: "property";
	readonly group: SectorGroup;
	readonly price: number;
	readonly rents: RentTiers;
}

export interface GalaxySpace extends SpaceCommon {
	readonly kind: "galaxy";
	readonly price: number;
	readonly rents: RentTiers;
}

export interface CardSpace extends SpaceCommon {
	readonly kind: "card";
	readonly deck: CardDeck;
}

export interface CornerSpace extends SpaceCommon {
	readonly kind: "corner";
	readonly corner: CornerKind;
	/** Mission Grant credited for passing or landing on Earth (space 0). */
	readonly grant?: number;
	/** Paired wormhole destination index (wormhole corners only). */
	readonly warpTo?: number;
}

export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

/** The four bespoke hull classes (fleet ship token art). */
export type HullClass = "vanguard" | "cassini" | "helios" | "aegis";

export interface PlayerState {
	readonly id: string;
	readonly callsign: string;
	readonly hull: HullClass;
	/** Livery tint as a CSS hex color (data only — no DOM references). */
	readonly livery: string;
	readonly credits: number;
	/** Orbital index 0–27 on the clockwise ring. */
	readonly position: number;
	readonly inBlackHole: boolean;
	/** Trapped rolls taken since capture (0 on the capture turn). */
	readonly blackHoleTurns: number;
}

export interface GameState {
	readonly players: readonly PlayerState[];
	readonly currentPlayerIndex: number;
	/** Global turn counter, 1-based; increments on every endTurn. */
	readonly turn: number;
	readonly lastRoll: readonly [DieFace, DieFace] | null;
}

/**
 * Immutable facts emitted by engine transitions. The view-layer
 * choreography queue replays these as staged beats over already-settled
 * state (docs/DESIGN-BRIEF.md §5).
 */
export type GameEvent =
	| {
			readonly type: "dice";
			readonly player: string;
			readonly faces: readonly [DieFace, DieFace];
			readonly total: number;
	  }
	| {
			readonly type: "move";
			readonly player: string;
			readonly from: number;
			readonly to: number;
			/** Successive spaces visited, one entry per tile stepped. */
			readonly path: readonly number[];
	  }
	| { readonly type: "earthGrant"; readonly player: string; readonly amount: number }
	| {
			readonly type: "warp";
			readonly player: string;
			readonly from: number;
			readonly to: number;
			readonly corner: CornerKind;
	  }
	| { readonly type: "blackHoleCapture"; readonly player: string }
	| {
			readonly type: "blackHoleEscape";
			readonly player: string;
			/** doubles = rolled doubles; fuel = paid burn; autoFuel = turn-3 auto-pay. */
			readonly via: "doubles" | "fuel" | "autoFuel";
			/** Credits spent on thruster fuel (0 for doubles). */
			readonly paid: number;
	  }
	| {
			readonly type: "turnEnded";
			readonly player: string;
			readonly nextPlayer: string;
			readonly turn: number;
	  };

export interface TurnOutcome {
	readonly state: GameState;
	readonly events: readonly GameEvent[];
}
