export const PLAYER_COUNTS = [2, 3, 4] as const;
export type PlayerCount = (typeof PLAYER_COUNTS)[number];

export const HULLS = ["vanguard", "cassini", "helios", "aegis"] as const;
export type Hull = (typeof HULLS)[number];

export type SpaceIndex =
	| 0
	| 1
	| 2
	| 3
	| 4
	| 5
	| 6
	| 7
	| 8
	| 9
	| 10
	| 11
	| 12
	| 13
	| 14
	| 15
	| 16
	| 17
	| 18
	| 19
	| 20
	| 21
	| 22
	| 23
	| 24
	| 25
	| 26
	| 27;

export type ColorGroup =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";
export type CardDeck = "anomaly" | "transmission";
export type CornerKind = "earth" | "wormhole" | "black-hole";
export type SpaceColorGroup = ColorGroup | CardDeck | CornerKind | "galaxy";

export type SpaceVisual =
	| "rock"
	| "gas-giant"
	| "moon"
	| "galaxy"
	| "anomaly"
	| "transmission"
	| "earth"
	| "wormhole"
	| "black-hole"
	| "gateway";

export interface SpaceBase {
	readonly index: SpaceIndex;
	readonly name: string;
	readonly colorGroup: SpaceColorGroup;
	readonly colorToken: string;
	readonly visual: SpaceVisual;
	/** Base purchase price; non-purchasable spaces use zero. */
	readonly price: number;
	/** Property tiers are base/1/2/3 outposts/starbase; galaxy tiers are ownership count. */
	readonly rentTiers: readonly number[];
}

export interface PropertySpace extends SpaceBase {
	readonly kind: "property";
	readonly colorGroup: ColorGroup;
	readonly rentTiers: readonly [number, number, number, number, number];
}

export interface GalaxySpace extends SpaceBase {
	readonly kind: "galaxy";
	readonly colorGroup: "galaxy";
	readonly rentTiers: readonly [number, number, number, number];
}

export interface CardSpace extends SpaceBase {
	readonly kind: "card";
	readonly colorGroup: CardDeck;
	readonly deck: CardDeck;
	readonly rentTiers: readonly [];
}

export interface CornerSpace extends SpaceBase {
	readonly kind: "corner";
	readonly colorGroup: CornerKind;
	readonly corner: CornerKind;
	readonly grant: number;
	readonly pairedIndex: SpaceIndex | null;
	readonly warpDistance: number;
	readonly fuelCost: number;
	readonly maxTurns: number;
	readonly rentTiers: readonly [];
}

export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

export interface DiceRoll {
	readonly first: DieValue;
	readonly second: DieValue;
}

export type DieValue = 1 | 2 | 3 | 4 | 5 | 6;

interface PlayerIdentity {
	readonly id: number;
	readonly name: string;
	readonly hull: Hull;
	readonly credits: number;
	readonly position: SpaceIndex;
}

/** The two fields are a discriminated union so a free ship cannot retain trap turns. */
export type Player = PlayerIdentity &
	(
		| { readonly inBlackHole: false; readonly blackHoleTurns: 0 }
		| { readonly inBlackHole: true; readonly blackHoleTurns: number }
	);

interface GameStateBase {
	readonly players: readonly Player[];
	readonly currentPlayerIndex: number;
	readonly round: number;
	readonly turn: number;
}

/** pendingRoll makes the paid-escape action use the roll that caused the choice. */
export type GameState = GameStateBase &
	(
		| { readonly phase: "awaiting-roll"; readonly pendingRoll: null }
		| { readonly phase: "awaiting-end-turn"; readonly pendingRoll: DiceRoll }
		| { readonly phase: "black-hole-choice"; readonly pendingRoll: DiceRoll }
	);

export type GamePhase = GameState["phase"];

export type MoveEvent =
	| {
			readonly type: "earth";
			readonly playerId: number;
			readonly amount: number;
			readonly source: "flight" | "warp";
	  }
	| {
			readonly type: "warp";
			readonly playerId: number;
			readonly from: SpaceIndex;
			readonly to: SpaceIndex;
	  }
	| { readonly type: "capture"; readonly playerId: number; readonly position: 14 }
	| {
			readonly type: "escape";
			readonly playerId: number;
			readonly method: "doubles" | "fuel" | "auto-fuel";
	  }
	| {
			readonly type: "hold";
			readonly playerId: number;
			readonly position: 14;
			readonly turns: number;
	  };

export interface WarpMovement {
	readonly from: SpaceIndex;
	readonly to: SpaceIndex;
	readonly path: readonly SpaceIndex[];
}

export interface MoveResult {
	readonly state: GameState;
	readonly dice: DiceRoll;
	/** Normal clockwise hops, including the space landed on before a warp. */
	readonly path: readonly SpaceIndex[];
	readonly warp: WarpMovement | null;
	readonly landing: SpaceIndex;
	readonly finalPosition: SpaceIndex;
	readonly captured: boolean;
	readonly escaped: boolean;
	readonly fuelPaid: boolean;
	readonly events: readonly MoveEvent[];
}
