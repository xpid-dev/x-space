/**
 * Core domain types for the Space Monopoly engine.
 *
 * Pure TypeScript contract layer: zero Svelte/DOM imports (lint-enforced for
 * `src/lib/engine/**`). Ring indices (0–27, clockwise from Earth) are rules
 * invariants; rendered grid coordinates are a view-layer concern only.
 */

/** The four canonical corner mechanics. */
export type CornerKind = "earth" | "wormhole" | "blackhole";

/** The 8 planetary sector identities (color-group pairs). */
export type SectorId =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

/** The two card decks (Milestone 3 populates their contents). */
export type CardDeckId = "anomaly" | "subspace";

export interface CornerSpace {
	readonly kind: "corner";
	readonly index: number;
	readonly name: string;
	readonly cornerKind: CornerKind;
}

/**
 * Rent progression for a property. Milestone 1 ships the table data; the
 * economy milestones (M2) consume it. `systemBonus` applies when a commander
 * owns both halves of the sector pair.
 */
export interface RentTable {
	readonly base: number;
	readonly systemBonus: number;
	readonly outposts: readonly [number, number, number];
	readonly starbase: number;
}

export interface PropertySpace {
	readonly kind: "property";
	readonly index: number;
	readonly name: string;
	readonly sector: SectorId;
	readonly price: number;
	readonly rent: RentTable;
}

/** Galaxy / warp-gate special space. Rent scales with galaxies held (M2). */
export interface GalaxySpace {
	readonly kind: "galaxy";
	readonly index: number;
	readonly name: string;
}

export interface CardSpace {
	readonly kind: "card";
	readonly index: number;
	readonly name: string;
	readonly deck: CardDeckId;
}

export type Space = CornerSpace | PropertySpace | GalaxySpace | CardSpace;

/** The four bespoke fleet hull classes (DESIGN-BRIEF §4). */
export type HullClass = "vanguard" | "cassini" | "helios" | "aegis";

export interface Player {
	readonly id: number;
	readonly name: string;
	readonly hull: HullClass;
	/** Livery hex color — presentation data kept in the model for M3 customization. */
	readonly livery: string;
	/** Canonical ring index 0–27. */
	readonly pos: number;
	readonly credits: number;
	readonly inBlackHole: boolean;
	/** Trapped turns elapsed since capture (auto-pay fires at 3). */
	readonly blackHoleTurns: number;
}

export type GamePhase = "await-roll" | "await-end" | "over";

/** Dispatch-log voice tones (Orbital Operations Dispatch copy). */
export type DispatchTone = "action" | "grant" | "warp" | "hazard" | "system";

export interface DispatchEntry {
	readonly id: number;
	readonly round: number;
	readonly text: string;
	readonly tone: DispatchTone;
}

export interface GameState {
	readonly players: readonly Player[];
	readonly currentPlayerIndex: number;
	readonly dice: readonly [number, number] | null;
	readonly phase: GamePhase;
	/** Starts at 1; increments each time the turn rotates past the last player. */
	readonly round: number;
	readonly log: readonly DispatchEntry[];
}

/** Injected random source — engine never touches Math.random (lint-enforced). */
export type Rng = () => number;

export type DicePair = readonly [number, number];

export type PlayerCount = 2 | 3 | 4;
