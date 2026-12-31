/**
 * Core domain types for the Space Monopoly engine.
 * Pure TypeScript — zero Svelte or DOM imports allowed in this directory.
 */

/** The eight planetary sector color identities (see DESIGN-BRIEF §2). */
export type SectorId =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

export type SpaceKind =
	| "earth"
	| "wormhole"
	| "blackhole"
	| "property"
	| "galaxy"
	| "anomaly"
	| "subspace";

interface BaseSpace {
	/** Canonical clockwise ring index, 0–27 (corners at 0/7/14/21). */
	index: number;
	name: string;
}

/** Corner: Earth (GO) — +200 CR Mission Grant on pass or land. */
export interface EarthSpace extends BaseSpace {
	kind: "earth";
}

/** Corner: Wormhole Alpha (7) / Beta (21) — warps +14 spaces forward. */
export interface WormholeSpace extends BaseSpace {
	kind: "wormhole";
}

/** Corner: Black Hole (Jail) — Event Horizon trap. */
export interface BlackHoleSpace extends BaseSpace {
	kind: "blackhole";
}

/** Planet/moon property with sector ribbon, price and base rent. */
export interface PropertySpace extends BaseSpace {
	kind: "property";
	sector: SectorId;
	price: number;
	rent: number;
}

/** Galaxy / Warp Gate — rent scales with owned galaxies (M2+). */
export interface GalaxySpace extends BaseSpace {
	kind: "galaxy";
}

/** Cosmic Anomaly or Subspace Transmission deck space. */
export interface CardSpace extends BaseSpace {
	kind: "anomaly" | "subspace";
}

export type Space =
	| EarthSpace
	| WormholeSpace
	| BlackHoleSpace
	| PropertySpace
	| GalaxySpace
	| CardSpace;

/** Four distinct fleet hull classes (bespoke SVG tokens, never emoji). */
export type Hull = "vanguard" | "cassini" | "helios" | "aegis";

export type Phase = "await-roll" | "await-end";

export interface Player {
	id: number;
	hull: Hull;
	/** Canonical ring index 0–27. */
	pos: number;
	credits: number;
	inBlackHole: boolean;
	/** Consecutive trapped turns spent inside the Event Horizon. */
	blackHoleTurns: number;
}

/**
 * Events emitted by a single engine transition (reset on every transition).
 * The view layer choreographs these; the engine stays synchronous and pure.
 */
export type TurnEvent =
	| { type: "moved"; playerId: number; from: number; to: number; path: number[] }
	| { type: "warp"; playerId: number; from: number; to: number; passesEarth: boolean }
	| { type: "earthPayout"; playerId: number }
	| { type: "trapped"; playerId: number }
	| { type: "freed"; playerId: number; by: "doubles" | "fuel" | "forced" }
	| { type: "fuelPaid"; playerId: number; amount: number };

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	/** Monotonic turn counter (increments on every endTurn). */
	turn: number;
	phase: Phase;
	dice: [number, number] | null;
	events: TurnEvent[];
}
