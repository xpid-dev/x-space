export const BOARD_SIZE = 28;
export const EARTH_INDEX = 0;
export const WORMHOLE_ALPHA_INDEX = 7;
export const BLACK_HOLE_INDEX = 14;
export const WORMHOLE_BETA_INDEX = 21;
export const WARP_DISTANCE = 14;
export const EARTH_GRANT = 200;
export const FUEL_COST = 50;
export const STARTING_CREDITS = 1500;

export type PlayerCount = 2 | 3 | 4;
export type DieFace = 1 | 2 | 3 | 4 | 5 | 6;
export type HullId = "vanguard" | "cassini" | "helios" | "aegis";
export type LiveryId = "ion" | "amber" | "violet" | "mint";
export type SectorId =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";
export type CardDeck = "anomaly" | "subspace";
export type SpaceGroup = SectorId | "galaxy" | CardDeck | "earth" | "wormhole" | "black-hole";
export type CornerId = "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";

export interface Space {
	readonly index: number;
	readonly name: string;
	readonly kind: "property" | "galaxy" | "card" | "corner";
	readonly group: SpaceGroup;
	readonly price: number | null;
	readonly rent: RentSchedule | null;
}

export interface RentSchedule {
	readonly base: number;
	readonly outpost1: number;
	readonly outpost2: number;
	readonly outpost3: number;
	readonly starbase: number;
}

export interface PropertySpace extends Space {
	readonly kind: "property";
	readonly group: SectorId;
	readonly price: number;
	readonly rent: RentSchedule;
}

export interface GalaxySpace extends Space {
	readonly kind: "galaxy";
	readonly group: "galaxy";
	readonly price: number;
	readonly rent: RentSchedule;
}

export interface CardSpace extends Space {
	readonly kind: "card";
	readonly group: CardDeck;
	readonly deck: CardDeck;
}

export interface CornerSpace extends Space {
	readonly kind: "corner";
	readonly group: "earth" | "wormhole" | "black-hole";
	readonly corner: CornerId;
}

export type BoardSpace = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

export interface DiceInput {
	readonly first: number;
	readonly second: number;
}

export interface Dice extends DiceInput {
	readonly first: DieFace;
	readonly second: DieFace;
	readonly total: number;
	readonly doubles: boolean;
}

interface PlayerIdentity {
	readonly id: string;
	readonly name: string;
	readonly hull: HullId;
	readonly livery: LiveryId;
	readonly credits: number;
	readonly position: number;
}

export type Player = PlayerIdentity &
	(
		| { readonly inBlackHole: false; readonly blackHoleTurns: 0 }
		| { readonly inBlackHole: true; readonly blackHoleTurns: 0 | 1 | 2 }
	);

interface GameStateBase {
	readonly players: readonly Player[];
	readonly currentPlayerIndex: number;
	readonly round: number;
	readonly log: readonly string[];
}

export interface AwaitingRollState extends GameStateBase {
	readonly phase: "awaitingRoll";
	readonly pendingRoll: null;
}

export interface AwaitingEscapeState extends GameStateBase {
	readonly phase: "awaitingEscape";
	readonly pendingRoll: Dice;
}

export interface AwaitingEndTurnState extends GameStateBase {
	readonly phase: "awaitingEndTurn";
	readonly pendingRoll: Dice;
}

/**
 * Invariants maintained by every transition:
 * - awaitingEscape requires a trapped current player and a non-double pending roll.
 * - Free players always have blackHoleTurns = 0; trapped players remain at sector 14
 *   until a doubles/fuel escape clears the trap before movement begins.
 * - awaitingRoll is valid for either a free player or the first roll of a trapped turn.
 */
export type GameState = AwaitingRollState | AwaitingEscapeState | AwaitingEndTurnState;

export type GameEvent =
	| { readonly type: "earth-grant"; readonly playerId: string; readonly amount: number }
	| {
			readonly type: "wormhole-warp";
			readonly playerId: string;
			readonly from: 7 | 21;
			readonly to: 7 | 21;
	  }
	| { readonly type: "black-hole-capture"; readonly playerId: string; readonly position: 14 }
	| {
			readonly type: "black-hole-escape";
			readonly playerId: string;
			readonly method: "doubles" | "fuel";
	  }
	| { readonly type: "fuel-payment"; readonly playerId: string; readonly amount: number }
	| { readonly type: "fuel-unavailable"; readonly playerId: string };

export interface MovementResult {
	readonly state: GameState;
	readonly dice: Dice;
	/** Ordinary clockwise hops, excluding the starting sector. */
	readonly path: readonly number[];
	/** Separate warp hops so the view can play a portal beat instead of 14 hops. */
	readonly warpPath: readonly number[];
	readonly events: readonly GameEvent[];
}
