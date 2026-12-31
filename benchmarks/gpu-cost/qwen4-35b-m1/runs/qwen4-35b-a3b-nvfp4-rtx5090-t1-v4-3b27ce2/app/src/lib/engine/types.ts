/**
 * Space Monopoly — core domain types.
 * Pure TypeScript: zero Svelte/DOM imports (see docs/ENGINEERING.md §1).
 */

/** A single six-sided die result. */
export type DieValue = 1 | 2 | 3 | 4 | 5 | 6;

/** A 2d6 roll, in physical order. */
export type Dice = readonly [DieValue, DieValue];

/** Injectable uniform random source in [0, 1). */
export type Rng = () => number;

/** The four bespoke fleet hull classes (DESIGN-BRIEF §4). */
export type HullClass = "vanguard" | "cassini" | "helios" | "aegis";

/** Planetary sector identities — color-group keys mapped to CSS tokens. */
export type SectorGroup =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

/** Discriminated space taxonomy for the 28-space ring. */
export type SpaceKind =
	| "earth"
	| "wormhole"
	| "blackhole"
	| "property"
	| "galaxy"
	| "anomaly"
	| "subspace";

export interface EarthSpace {
	kind: "earth";
	index: number;
	name: string;
	corner: true;
}

export interface WormholeSpace {
	kind: "wormhole";
	index: number;
	name: string;
	corner: true;
	/** Ring index this portal warps to (always the paired wormhole). */
	warpTo: number;
	/** Whether the warp leg passes Earth (Beta → Alpha collects the grant). */
	warpGrantsEarth: boolean;
}

export interface BlackHoleSpace {
	kind: "blackhole";
	index: number;
	name: string;
	corner: true;
}

export interface PropertySpace {
	kind: "property";
	index: number;
	name: string;
	corner: false;
	group: SectorGroup;
	price: number;
	/** Rent ladder: base, System Bonus (2×), Outposts 1–3, Starbase. */
	rentTiers: readonly [number, number, number, number, number, number];
	/** True for The Moon — the Home Orbit boardwalk prize. */
	boardwalk: boolean;
}

export interface GalaxySpace {
	kind: "galaxy";
	index: number;
	name: string;
	corner: false;
	price: number;
}

export interface AnomalySpace {
	kind: "anomaly";
	index: number;
	name: string;
	corner: false;
}

export interface SubspaceSpace {
	kind: "subspace";
	index: number;
	name: string;
	corner: false;
}

/** One of the 28 ring spaces. */
export type Space =
	| EarthSpace
	| WormholeSpace
	| BlackHoleSpace
	| PropertySpace
	| GalaxySpace
	| AnomalySpace
	| SubspaceSpace;

export interface Player {
	id: number;
	name: string;
	hullClass: HullClass;
	/** Ring position 0–27. */
	pos: number;
	credits: number;
	inBlackHole: boolean;
	/** Consecutive failed escape rolls while trapped (0 when free). */
	blackHoleTurns: number;
}

/** Minimal M1 phase enum: may roll, or has rolled and awaits End Turn. */
export type Phase = "roll" | "resolved";

export interface GameState {
	players: readonly Player[];
	currentPlayerIndex: number;
	/** Total turns elapsed across all players. */
	turnCount: number;
	phase: Phase;
	/** Most recent 2d6 roll (null before the first roll). */
	dice: Dice | null;
	/** Injectable RNG — tests/E2E script it; production uses Math.random. */
	rng: Rng;
}

/** Wormhole warp record produced by a move. */
export interface WarpRecord {
	from: number;
	to: number;
	/** Mission Grant credited for passing Earth during the warp leg. */
	payout: number;
}

/** Black Hole escape record (null when no escape happened). */
export interface EscapeRecord {
	kind: "doubles" | "fuel" | "auto-fuel";
	/** Ring position the ship escaped from (always the Black Hole). */
	from: number;
}

/**
 * Full narrative of one `rollDiceAndMove` action, consumed by the
 * view-layer choreography director (docs/DESIGN-BRIEF.md §5).
 */
export interface MoveTrace {
	playerIndex: number;
	/** Ring position the ship occupied before the roll. */
	startPos: number;
	dice: Dice;
	isDoubles: boolean;
	/** Tiles stepped in order (exclusive of start, inclusive of raw landing). */
	path: readonly number[];
	/** Credits gained from passing/landing on Earth during the move leg. */
	earthPayout: number;
	/** Wormhole warp record, if the raw landing was a portal. */
	warp: WarpRecord | null;
	/** True when the move (or escape move) ended trapped at the Black Hole. */
	captured: boolean;
	/** Escape resolution for a trapped player's roll, if any. */
	escape: EscapeRecord | null;
	finalPos: number;
}

/** Result of `rollDiceAndMove`: settled state plus its narrative trace. */
export interface RollResult {
	state: GameState;
	trace: MoveTrace;
}
