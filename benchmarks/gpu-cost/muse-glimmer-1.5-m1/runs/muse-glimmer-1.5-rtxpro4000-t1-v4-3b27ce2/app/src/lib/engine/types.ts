export type SectorGroupId =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

export type HullId = "vanguard" | "cassini" | "helios" | "aegis";

export interface BaseSpace {
	index: number;
	name: string;
}

/**
 * rentTiers convention (published for M2, do not reinterpret silently):
 * [0] base rent, [1] pair / system-bonus rent (2x base), [2] developed rent,
 * [3] starbase / max-tier rent.
 */
export interface PropertySpace extends BaseSpace {
	kind: "property";
	group: SectorGroupId;
	basePrice: number;
	rentTiers: [number, number, number, number];
}

/** rentTiers: rent when owner holds 1, 2, 3, then 4 galaxies. */
export interface GalaxySpace extends BaseSpace {
	kind: "galaxy";
	price: number;
	rentTiers: [number, number, number, number];
}

export interface CardSpace extends BaseSpace {
	kind: "card";
	deck: "anomaly" | "subspace";
}

export interface CornerSpace extends BaseSpace {
	kind: "corner";
	corner: "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";
}

export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

export interface Player {
	id: number;
	name: string;
	hull: HullId;
	/** Livery hex used for tokens, ribbons and standings. */
	color: string;
	position: number;
	credits: number;
	inBlackHole: boolean;
	blackHoleTurns: number;
}

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	turnCount: number;
	lastRoll?: [number, number];
}

export type GameEvent =
	| { type: "earth-grant"; playerId: number; amount: number; reason: "pass" | "land" | "warp" }
	| { type: "wormhole-warp"; playerId: number; from: number; to: number }
	| { type: "black-hole-captured"; playerId: number }
	| {
			type: "black-hole-escape";
			playerId: number;
			method: "doubles" | "fuel" | "auto-fuel";
	  }
	| { type: "black-hole-stayed"; playerId: number; turns: number };

export interface RollResult {
	state: GameState;
	roll: [number, number];
	/**
	 * Dice-step tiles visited, starting with the first stepped tile and ending
	 * with the pre-warp landing tile. Does NOT include the 14-space warp jump;
	 * the view animates steps, then streaks to the warped destination.
	 * Empty when a trapped player fails to escape.
	 */
	path: number[];
	events: GameEvent[];
}
