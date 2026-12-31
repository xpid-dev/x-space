/**
 * Space Monopoly — core domain types.
 *
 * Pure TypeScript contract for the headless engine. `src/lib/engine/` must
 * never import Svelte, SvelteKit, DOM APIs, or timers (enforced by ESLint).
 */

/** A single die face. */
export type DieValue = 1 | 2 | 3 | 4 | 5 | 6;

/** Distributive Omit so key-removal works per-variant on a union (e.g. GameEvent). */
export type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** Injected random source returning `[0, 1)`. Keeps the engine deterministic and testable. */
export type Rng = () => number;

export type PlayerCount = 2 | 3 | 4;

/** The 8 planetary sector identities (DESIGN-BRIEF §2 color ribbons). */
export type SectorId =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

export type CornerId = "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";

export type CardDeckId = "cosmic-anomaly" | "subspace-transmission";

export interface PropertySpace {
	readonly index: number;
	readonly kind: "property";
	readonly name: string;
	readonly sector: SectorId;
	readonly price: number;
	/**
	 * Milestone 1 placeholder tiers: [base, system bonus, outposts, starbase].
	 * Milestone 2 owns the real economy curve — these are documented defaults.
	 */
	readonly rentTiers: readonly [number, number, number, number];
}

export interface GalaxySpace {
	readonly index: number;
	readonly kind: "galaxy";
	readonly name: string;
}

export interface CardSpace {
	readonly index: number;
	readonly kind: "anomaly-card" | "subspace-card";
	readonly name: string;
	readonly deck: CardDeckId;
}

export interface CornerSpace {
	readonly index: number;
	readonly kind: "corner";
	readonly name: string;
	readonly cornerId: CornerId;
}

export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

export interface Player {
	readonly id: number;
	readonly name: string;
	/** Livery hex assigned by the default fleet configuration (Milestone 3 customizes). */
	readonly livery: string;
	/** Ring position 0–27 (settled engine truth; the view animates toward it). */
	position: number;
	credits: number;
	inBlackHole: boolean;
	/**
	 * Completed trapped turns. Auto fuel-burn fires on the third trapped turn,
	 * i.e. when this counter is `BLACK_HOLE_AUTO_PAY_TURNS` (2) at roll time.
	 */
	blackHoleTurns: number;
}

export interface DiceRoll {
	readonly faces: readonly [DieValue, DieValue];
	readonly total: number;
	readonly doubles: boolean;
}

/** Everything the view-layer choreography director needs to replay one roll. */
export interface LastMove {
	readonly playerId: number;
	readonly roll: DiceRoll;
	/** Position before the dice move. */
	readonly from: number;
	/** Tiles stepped one-by-one, ending at the dice landing tile (`landedOn`). */
	readonly path: readonly number[];
	/** Space the dice move ended on, before warp/capture resolution. */
	readonly landedOn: number;
	/** Warp applied to the dice landing tile, if any. */
	readonly warped: { readonly from: number; readonly to: number } | null;
	/** True when the ship was captured by the Black Hole on `landedOn`. */
	readonly captured: boolean;
	/** True when the Earth Mission Grant (+200 CR) was credited this move (dice pass or warp pass). */
	readonly earthGrant: boolean;
	/** Final settled position after all special-space resolution. */
	readonly destination: number;
}

export type GamePhase =
	/** Active player may roll. */
	| "awaiting-roll"
	/** Trapped player may burn fuel (50 CR) or hold position and end the turn. */
	| "awaiting-fuel"
	/** Move resolved; the player ends their turn. */
	| "awaiting-end";

/** Typed dispatch events — the view layer maps these to mission-control voice copy. */
export type GameEvent =
	| { readonly type: "match-launched"; readonly playerCount: number; readonly round: number }
	| {
			readonly type: "dice-rolled";
			readonly playerId: number;
			readonly roll: DiceRoll;
			readonly round: number;
	  }
	| {
			readonly type: "ship-moved";
			readonly playerId: number;
			readonly from: number;
			readonly to: number;
			readonly round: number;
	  }
	| {
			readonly type: "earth-grant";
			readonly playerId: number;
			readonly amount: number;
			readonly round: number;
	  }
	| {
			readonly type: "wormhole-warp";
			readonly playerId: number;
			readonly from: number;
			readonly to: number;
			readonly round: number;
	  }
	| { readonly type: "black-hole-captured"; readonly playerId: number; readonly round: number }
	| {
			readonly type: "black-hole-released";
			readonly playerId: number;
			readonly method: "doubles" | "fuel" | "auto-pay";
			readonly round: number;
	  }
	| {
			readonly type: "fuel-paid";
			readonly playerId: number;
			readonly amount: number;
			readonly auto: boolean;
			readonly round: number;
	  }
	| { readonly type: "turn-ended"; readonly playerId: number; readonly round: number };

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	phase: GamePhase;
	/** Match round counter; increments when the index wraps back to player 0. */
	round: number;
	lastRoll: DiceRoll | null;
	lastMove: LastMove | null;
	log: GameEvent[];
}
