/**
 * Space Monopoly — core domain types.
 *
 * Pure TypeScript: no Svelte, SvelteKit, DOM, or browser imports allowed here
 * (enforced by eslint.config.js). All randomness is injected via `Rng`.
 */

/** Canonical clockwise ring position of a space (0–27). */
export type RingIndex = number;

/** The eight planetary sector identities (color-pair groups). */
export type SectorGroup =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

/** Card decks introduced in Milestone 3; recorded on the board now. */
export type CardDeck = "anomaly" | "subspace";

export interface SpaceBase {
	/** Canonical clockwise ring index (0–27). */
	readonly index: RingIndex;
	readonly name: string;
}

/** A purchasable planet/moon. `rentTiers`: [base, outpost1, outpost2, outpost3, starbase]. */
export interface PropertySpace extends SpaceBase {
	readonly kind: "property";
	readonly group: SectorGroup;
	readonly price: number;
	readonly rentTiers: readonly [number, number, number, number, number];
}

/** A purchasable Galaxy / Warp Gate. M2 rent scales with galaxies owned. */
export interface GalaxySpace extends SpaceBase {
	readonly kind: "galaxy";
	readonly price: number;
}

export interface CardSpace extends SpaceBase {
	readonly kind: "card";
	readonly deck: CardDeck;
}

/** Earth (GO): collect the Mission Grant when passing or landing. */
export interface EarthSpace extends SpaceBase {
	readonly kind: "earth";
	readonly grant: number;
}

/** Wormhole portal: warps `destination` spaces forward in the direction of play. */
export interface WormholeSpace extends SpaceBase {
	readonly kind: "wormhole";
	readonly destination: RingIndex;
}

/** Black Hole (Jail): landing here traps the ship in the Event Horizon. */
export interface BlackHoleSpace extends SpaceBase {
	readonly kind: "blackhole";
}

export type Space =
	| PropertySpace
	| GalaxySpace
	| CardSpace
	| EarthSpace
	| WormholeSpace
	| BlackHoleSpace;

/** Four distinct fleet hull classes (view layer maps hull → livery color). */
export type ShipHull = "vanguard" | "cassini" | "helios" | "aegis";

export type PlayerCount = 2 | 3 | 4;

export interface Player {
	readonly id: number;
	readonly hull: ShipHull;
	readonly callsign: string;
	/** Canonical ring index 0–27. */
	pos: RingIndex;
	credits: number;
	inBlackHole: boolean;
	/** Trapped turns elapsed since capture (0 on the capture turn). */
	blackHoleTurns: number;
}

/** Turn gating: a player rolls once per turn, then ends the turn. */
export type TurnPhase = "roll" | "end";

export interface GameState {
	readonly players: readonly Player[];
	currentPlayerIndex: number;
	turnPhase: TurnPhase;
	/** Most recent resolved roll (null before the first roll). */
	lastResult: TurnResult | null;
}

/**
 * Black Hole resolution for a turn:
 * - `captured`: normal move landed on the Black Hole.
 * - `trapped`: trapped turn, no doubles, could not afford fuel — stays trapped.
 * - `freed`: trapped turn, rolled doubles — escapes and moves.
 * - `escaped-fuel`: trapped turn, no doubles — paid fuel, stays on space 14.
 * - `escaped-auto`: trapped turn 3+ without fuel — auto-pay (clamped to 0 CR).
 */
export type BlackHoleOutcome = "captured" | "trapped" | "freed" | "escaped-fuel" | "escaped-auto";

/**
 * Fully resolved outcome of one `rollDiceAndMove` call.
 *
 * - `steps` holds the tile indices traversed (origin excluded, final landing
 *   included) so the view-layer choreography can animate hop-by-hop without
 *   recomputing path math. A wormhole jump is expressed via `wormholeWarp`
 *   (a beat, not steps).
 * - `landedOn` is the final tile index after any warp resolution.
 * - Warp destinations are final: a warp never re-triggers another warp.
 */
export interface TurnResult {
	readonly dice: readonly [number, number];
	readonly total: number;
	readonly doubles: boolean;
	readonly steps: readonly RingIndex[];
	readonly landedOn: RingIndex;
	/** True when the move passed or landed on Earth (space 0). */
	readonly earthGrant: boolean;
	readonly wormholeWarp?: {
		readonly from: RingIndex;
		readonly to: RingIndex;
		readonly grant: boolean;
	};
	readonly blackHole?: BlackHoleOutcome;
	/** Net credit change from this turn (grants minus fuel payments). */
	readonly creditsDelta: number;
}

/** Outcome of a state transition: the settled state plus what happened. */
export interface TurnOutcome {
	readonly state: GameState;
	readonly result: TurnResult;
}

/** Deterministic random source in [0, 1). Injected — never `Math.random` in engine code. */
export type Rng = () => number;
