/**
 * Space Monopoly — core domain types.
 * Pure TypeScript; zero Svelte/DOM imports in this directory (enforced by
 * engine-purity.test.ts). Engine state is plain, serializable data.
 */

/** The four corner spaces, keyed by their canonical ring index. */
export const CORNER_INDICES = {
	earth: 0,
	wormholeAlpha: 7,
	blackHole: 14,
	wormholeBeta: 21,
} as const;

/** Total spaces on the clockwise ring. */
export const BOARD_SIZE = 28;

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

export type GalaxyKind = "andromeda" | "whirlpool" | "sombrero" | "triangulum";

export type CardDeckKind = "anomaly" | "transmission";

export interface CornerSpace {
	readonly kind: "corner";
	readonly index: number;
	readonly name: string;
	readonly corner: CornerKind;
	/** Diegetic dispatch blurb shown on the tile readout. */
	readonly note: string;
}

export interface PropertySpace {
	readonly kind: "property";
	readonly index: number;
	readonly name: string;
	readonly sector: SectorId;
	/** Base purchase price in Credits (two-way-door default; M2 economy tunes it). */
	readonly price: number;
	/** Base rent ladder, ascending with upgrade tier (M2+ reads this). */
	readonly rents: readonly [number, number, number, number];
}

export interface GalaxySpace {
	readonly kind: "galaxy";
	readonly index: number;
	readonly name: string;
	readonly galaxy: GalaxyKind;
	/** Base rent the warp gate charges (scales with Galaxies owned in M2+). */
	readonly price: number;
	readonly rent: number;
}

export interface CardSpace {
	readonly kind: "card";
	readonly index: number;
	readonly name: string;
	readonly deck: CardDeckKind;
}

/** Discriminated union of every space on the 28-ring. */
export type Space = CornerSpace | PropertySpace | GalaxySpace | CardSpace;

export type ShipClass = "vanguard" | "cassini" | "helios" | "aegis";

export interface Player {
	readonly id: number;
	readonly name: string;
	readonly ship: ShipClass;
	/** Livery color token (hex) used by the view layer. */
	readonly color: string;
	pos: number;
	credits: number;
	inBlackHole: boolean;
	/** Consecutive trapped turns spent; 0..MAX_BLACKHOLE_TURNS. */
	blackHoleTurns: number;
}

export interface DiceRoll {
	readonly dice: [number, number];
	readonly total: number;
	readonly doubles: boolean;
}

/**
 * Replay input for the view-layer choreography queue. The engine settles state
 * synchronously and returns this alongside it — the engine never animates.
 */
export interface RollOutcome {
	readonly playerId: number;
	readonly roll: DiceRoll;
	/** Every ring index stepped over, in order, including the landing space. */
	readonly path: readonly number[];
	/** True when the landing space triggered a wormhole warp (once per move). */
	readonly warped: boolean;
	readonly warpFrom: number | null;
	readonly warpTo: number | null;
	/** True when the player passed or landed on Earth during this move. */
	readonly earthGrant: boolean;
	/** True when the move ended trapped at the Black Hole. */
	readonly trapped: boolean;
	/** Trapped turn escaped by rolling doubles. */
	readonly escapedDoubles: boolean;
	/** Trapped turn escaped by burning thruster fuel (manual or auto on turn 3). */
	readonly fuelPaid: number | null;
	/** True when the escape/move was resolved by the turn-3 auto-pay safety net. */
	readonly autoPaid: boolean;
	/** Ring index the ship finally rests on (post-warp, post-capture). */
	readonly finalPos: number;
}

export interface GameState {
	readonly players: readonly Player[];
	currentPlayerIndex: number;
	turnCount: number;
	round: number;
	/** Last settled roll, for HUD readouts (null before the first roll). */
	lastRoll: DiceRoll | null;
}

/** Injectable dice RNG: returns a float in [0, 1). Defaults to Math.random. */
export type DiceRng = () => number;
