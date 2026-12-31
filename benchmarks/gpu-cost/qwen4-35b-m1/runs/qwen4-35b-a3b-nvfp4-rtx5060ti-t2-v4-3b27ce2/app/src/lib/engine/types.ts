/**
 * Core domain types for the Space Monopoly engine.
 * Pure TypeScript — zero Svelte/DOM imports (see docs/ENGINEERING.md §1).
 */

/** A single six-sided die value. */
export type DieValue = 1 | 2 | 3 | 4 | 5 | 6;

/** Injectable random-number source: returns a float in [0, 1). */
export type Rng = () => number;

/** The eight planetary sector color groups (DESIGN-BRIEF §2). `null` for corners/specials. */
export type SectorId =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

/** Discriminator for the 28 ring spaces. */
export type SpaceKind =
	| "earth"
	| "wormhole"
	| "blackhole"
	| "property"
	| "galaxy"
	| "anomaly"
	| "subspace";

/** View-layer hint selecting the bespoke SVG emblem (engine logic ignores it). */
export type EmblemId =
	| "earth"
	| "wormhole"
	| "blackhole"
	| "galaxy"
	| "anomaly"
	| "subspace"
	| "rocky-orb"
	| "red-orb"
	| "belt-orb"
	| "gas-giant"
	| "ringed-orb"
	| "ice-orb"
	| "kuiper-orb"
	| "gateway"
	| "crescent";

/**
 * One of the 28 clockwise ring spaces. Geometry is a view-layer concern —
 * the engine only ever references `index` (0–27).
 */
export interface Space {
	readonly index: number;
	readonly kind: SpaceKind;
	readonly name: string;
	readonly sector: SectorId | null;
	readonly price: number;
	/** Rent curve placeholder populated for data completeness; economy lands in M2. */
	readonly rentTiers: readonly number[];
	readonly emblem: EmblemId;
}

/** Fleet hull classes — bespoke SVG token silhouettes (DESIGN-BRIEF §4). */
export type HullId = 0 | 1 | 2 | 3;

export interface Player {
	readonly id: number;
	/** Callsign; M3 adds custom names in Setup. */
	readonly name: string;
	readonly hull: HullId;
	/** Ring position 0–27. */
	pos: number;
	credits: number;
	inBlackHole: boolean;
	/** Consecutive trapped (non-doubles) turns; auto fuel-pay at 3. */
	blackHoleTurns: number;
}

export type GamePhase = "await-roll" | "await-end" | "blackhole-choice";

/**
 * Engine-emitted facts for the view layer (choreography + dispatch log).
 * The engine stays synchronous; the director animates toward settled state.
 */
export type GameEvent =
	| { type: "rolled"; player: number; dice: readonly [DieValue, DieValue]; total: number }
	| { type: "moved"; player: number; from: number; to: number; path: readonly number[] }
	| { type: "earth-grant"; player: number; amount: number }
	| { type: "wormhole-warp"; player: number; from: number; to: number }
	| { type: "blackhole-capture"; player: number }
	| { type: "blackhole-escape"; player: number; method: "doubles" | "fuel" }
	| { type: "fuel-paid"; player: number; amount: number }
	| { type: "orbit-held"; player: number }
	| { type: "turn-ended"; player: number };

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	dice: readonly [DieValue, DieValue] | null;
	/** 1-based turn counter. */
	turn: number;
	phase: GamePhase;
	/** Facts produced by the most recent transition (replaced each call). */
	events: readonly GameEvent[];
}
