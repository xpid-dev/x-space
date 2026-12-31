/**
 * Space Monopoly — pure domain types.
 *
 * Engine purity contract: zero Svelte/DOM imports here. Rendered geometry
 * (grid coordinates, CSS) is a view-layer concern and lives outside `engine/`.
 */

/** Every distinct space mechanic on the 28-space ring. */
export type SpaceKind =
	| "earth"
	| "wormhole"
	| "blackhole"
	| "property"
	| "galaxy"
	| "anomaly"
	| "subspace";

/** The 8 symmetrical planetary color groups (2 properties each, `docs/1-overview.md` §2). */
export type ColorGroupId =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

export interface EarthSpace {
	kind: "earth";
	index: number;
	name: string;
}

export interface WormholeSpace {
	kind: "wormhole";
	index: number;
	name: string;
	/** Fixed warp destination (always the paired wormhole: 7 ↔ 21). Warp never chains. */
	target: number;
}

export interface BlackHoleSpace {
	kind: "blackhole";
	index: number;
	name: string;
}

export interface PropertySpace {
	kind: "property";
	index: number;
	name: string;
	price: number;
	/**
	 * Canonical rent schedule consumed by later milestones (M2 economy):
	 * `[base, system-bonus (full pair), outpost-1, outpost-2, outpost-3, starbase]`.
	 */
	rentTiers: readonly number[];
	colorGroup: ColorGroupId;
	/** Pair index within the color group (0 = first property, 1 = second). */
	pairIndex: 0 | 1;
}

export interface GalaxySpace {
	kind: "galaxy";
	index: number;
	name: string;
}

/** Cosmic Anomaly / Subspace Transmission deck spaces (card draws arrive in M3). */
export interface CardSpace {
	kind: "anomaly" | "subspace";
	index: number;
	name: string;
}

export type Space =
	| EarthSpace
	| WormholeSpace
	| BlackHoleSpace
	| PropertySpace
	| GalaxySpace
	| CardSpace;

/** The four corner spaces (Earth, both Wormholes, Black Hole). */
export type CornerSpace = EarthSpace | WormholeSpace | BlackHoleSpace;

export interface Player {
	id: number;
	/** Ring position `0`–`27`. */
	pos: number;
	credits: number;
	inBlackHole: boolean;
	/** Consecutive trapped turns; monotonic while trapped, reset when freed. */
	blackHoleTurns: number;
}

export interface DiceResult {
	dice: readonly [number, number];
	total: number;
	doubles: boolean;
}

export interface GameState {
	players: readonly Player[];
	currentPlayerIndex: number;
	lastRoll: DiceResult | null;
	/** 1-based turn counter, incremented by `endTurn`. */
	turn: number;
}

/**
 * Engine events drive view-layer choreography. Emission order contract
 * (choreography sequences beats deterministically from this list):
 * `blackhole-freed` → `moved` → `earth-grant` → `warp` → `earth-grant`
 * (`warp-pass`) → `blackhole-capture` | `blackhole-held`.
 */
export type GameEvent =
	| { type: "moved"; playerId: number; from: number; to: number; path: readonly number[] }
	| { type: "earth-grant"; playerId: number; amount: number; via: "land" | "pass" | "warp-pass" }
	| { type: "warp"; playerId: number; from: number; to: number }
	| { type: "blackhole-capture"; playerId: number }
	| { type: "blackhole-held"; playerId: number; turns: number }
	| { type: "blackhole-freed"; playerId: number; method: "doubles" | "fuel" | "auto-fuel" };

/** Injectable random source: returns `[0, 1)`. Tests inject deterministic queues. */
export type Rng = () => number;
