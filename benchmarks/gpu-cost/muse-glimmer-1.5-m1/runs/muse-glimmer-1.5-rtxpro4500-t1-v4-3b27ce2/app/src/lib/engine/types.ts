/**
 * Core domain types for Space Monopoly.
 *
 * Pure TypeScript — no Svelte, DOM, or runtime imports. The canonical
 * position of a space is its index in `BOARD` (array order, 0–27 clockwise);
 * `Space` variants deliberately carry no grid coordinates (view-layer concern).
 */

export type HullId = "vanguard" | "cassini" | "helios" | "aegis";

export const HULL_IDS: readonly HullId[] = ["vanguard", "cassini", "helios", "aegis"];

export const HULL_NAMES: Readonly<Record<HullId, string>> = {
	vanguard: "Vanguard",
	cassini: "Cassini",
	helios: "Helios",
	aegis: "Aegis",
};

/** The 8 planetary sector groups (2-property pairs), in board order. */
export type SectorGroup =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

export const SECTOR_NAMES: Readonly<Record<SectorGroup, string>> = {
	"inner-rock": "Inner Rock",
	"red-frontier": "Red Frontier",
	"asteroid-belt": "Asteroid Belt",
	"jovian-system": "Jovian System",
	"ringed-sector": "Ringed Sector",
	"ice-giants": "Ice Giants",
	"kuiper-edge": "Kuiper Edge",
	"home-orbit": "Home Orbit",
};

export type DicePair = readonly [number, number];

/**
 * A property / planet space. `rent` has exactly 5 tiers:
 * `[base, +1 Outpost, +2 Outposts, +3 Outposts, Starbase]`.
 * (System-bonus doubling and mortgage rules arrive in Milestone 2.)
 */
export interface PropertySpace {
	kind: "property";
	name: string;
	group: SectorGroup;
	price: number;
	rent: readonly [number, number, number, number, number];
}

/** Galaxy / Warp Gate — rent scales with Galaxies owned (Milestone 2). */
export interface GalaxySpace {
	kind: "galaxy";
	name: string;
}

/** Card draw space. `deck` selects which deck is drawn from (Milestone 3). */
export interface CardSpace {
	kind: "card";
	name: string;
	deck: "anomaly" | "subspace";
}

export type CornerId = "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";

export interface CornerSpace {
	kind: "corner";
	name: string;
	corner: CornerId;
}

export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

export interface Player {
	id: number;
	name: string;
	hull: HullId;
	position: number;
	credits: number;
	inBlackHole: boolean;
	/** Failed escape attempts so far this stay (capped at 3). 0 on trap. */
	blackHoleTurns: number;
}

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	lastRoll: DicePair | null;
	/** Completed full rounds (increments when the turn wraps back to player 0). */
	turnNumber: number;
}

/** Structured outcome of a roll, for the dispatch log and choreography. */
export type GameEvent =
	| { type: "roll"; playerId: number; dice: DicePair; total: number }
	| { type: "earth-grant"; playerId: number; amount: number; via: "pass" | "warp" }
	| { type: "warp"; playerId: number; from: number; to: number }
	| { type: "trap"; playerId: number; at: number }
	| {
			type: "escape";
			playerId: number;
			method: "doubles" | "pay" | "auto-pay";
			amount: number;
	  }
	| { type: "escape-fail"; playerId: number; attempts: number }
	| { type: "move"; playerId: number; from: number; to: number; total: number };

export interface RollResult {
	state: GameState;
	events: GameEvent[];
	/**
	 * Every tile visited, in order: one entry per dice step (wrapping mod 28),
	 * plus the warp destination as the final entry when a warp occurs.
	 * Empty when a trapped player fails to escape. The start tile is excluded.
	 */
	path: number[];
	/** Warp entry tile, or `null` when the roll did not warp. */
	warpFrom: number | null;
	/** Warp destination tile, or `null` when the roll did not warp. */
	warpTo: number | null;
	/** True when the roll freed a trapped player. */
	escaped: boolean;
}
