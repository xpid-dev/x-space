/**
 * Core domain types for the Space Monopoly engine.
 *
 * Pure TypeScript — zero Svelte/DOM imports (enforced by eslint config).
 * The 28-space ring is fixed: corners live at indices 0 / 7 / 14 / 21.
 * Rendered geometry is a view-layer concern (see src/lib/components/board/).
 */

/** Clockwise ring size — invariant of the game rules. */
export const BOARD_SIZE = 28;

export type SpaceKind = "corner" | "property" | "galaxy" | "card";

/** The 8 planetary sector identities (docs/DESIGN-BRIEF.md §2). */
export type SectorId =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

export type CornerId = "earth" | "wormhole-alpha" | "blackhole" | "wormhole-beta";

export type CardDeckId = "anomaly" | "subspace";

/** Rent schedule for a property. M1 documents the tiers; M2 consumes them. */
export interface RentTiers {
	/** Rent while owning only one property of the sector pair. */
	base: number;
	/** Rent with the sector pair complete (System Bonus — doubles base). */
	system: number;
	/** Rent with 1, 2, or 3 Outposts built (pair must be complete). */
	outposts: readonly [number, number, number];
	/** Rent with the Starbase citadel online (replaces 3-Outpost tier). */
	starbase: number;
}

export interface CornerSpace {
	readonly index: number;
	readonly name: string;
	readonly kind: "corner";
	readonly cornerId: CornerId;
}

export interface PropertySpace {
	readonly index: number;
	readonly name: string;
	readonly kind: "property";
	readonly sector: SectorId;
	readonly price: number;
	readonly rent: RentTiers;
}

export interface GalaxySpace {
	readonly index: number;
	readonly name: string;
	readonly kind: "galaxy";
}

export interface CardSpace {
	readonly index: number;
	readonly name: string;
	readonly kind: "card";
	readonly deck: CardDeckId;
}

/** Discriminated union of every tile on the 28-space ring. */
export type Space = CornerSpace | PropertySpace | GalaxySpace | CardSpace;

/** The four bespoke fleet hull classes (docs/DESIGN-BRIEF.md §4). */
export type ShipId = "vanguard" | "cassini" | "helios" | "aegis";

export interface Player {
	readonly id: number;
	/** Dispatch-voice callsign, e.g. "VANGUARD-1". */
	readonly name: string;
	readonly shipId: ShipId;
	/** Livery color (CSS hex) used by tokens, standings, and ribbons. */
	readonly livery: string;
	readonly credits: number;
	/** Ring index 0–27. */
	readonly position: number;
	readonly inBlackHole: boolean;
	/** Trapped turns elapsed: 0 on capture, auto-fuel-burn at 3. */
	readonly blackHoleTurns: number;
}

export interface DiceResult {
	readonly dice: readonly [number, number];
	readonly total: number;
	readonly doubles: boolean;
}

export interface GameState {
	readonly players: readonly Player[];
	readonly currentPlayerIndex: number;
	/** Increments when play wraps back to player 0. */
	readonly round: number;
	/** Most recent roll (kept for the dice tray readout; null after endTurn). */
	readonly lastRoll: DiceResult | null;
	/** True once the active player has resolved their action this turn. */
	readonly rolledThisTurn: boolean;
}

/** Injectable uniform [0,1) random source — keeps the engine deterministic. */
export type DiceRng = () => number;
