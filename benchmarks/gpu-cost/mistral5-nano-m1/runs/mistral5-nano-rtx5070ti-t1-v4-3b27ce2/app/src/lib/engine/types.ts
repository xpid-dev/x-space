export const BOARD_SIZE = 28;
export const STARTING_CREDITS = 1500;
export const EARTH_GRANT = 200;
export const BLACK_HOLE_FUEL_COST = 50;

export type PlanetarySector =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

export type HullClass = "vanguard" | "cassini" | "helios" | "aegis";
export type CardDeck = "anomaly" | "transmission";
export type CornerKind = "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";

interface SpaceBase {
	index: number;
	name: string;
	color: string;
}

export interface PropertySpace extends SpaceBase {
	kind: "property";
	sector: PlanetarySector;
	price: number;
	/** Base rent, three Outpost tiers, and Starbase rent. */
	rents: readonly [number, number, number, number, number];
}

export interface GalaxySpace extends SpaceBase {
	kind: "galaxy";
	price: number;
	/** Rent for one through four owned Galaxies. */
	rents: readonly [number, number, number, number];
}

export interface CardSpace extends SpaceBase {
	kind: "card";
	deck: CardDeck;
}

export interface CornerSpace extends SpaceBase {
	kind: "corner";
	corner: CornerKind;
}

export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

export type PlayerStatus = { kind: "active" } | { kind: "black-hole"; turns: number };

export interface Player {
	id: string;
	name: string;
	hull: HullClass;
	livery: string;
	credits: number;
	position: number;
	status: PlayerStatus;
}

export type GamePhase = "awaiting-roll" | "awaiting-end-turn";

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	round: number;
	phase: GamePhase;
}

export type Dice = [number, number];
export type DiceRoller = () => number;

export interface MovementSegment {
	kind: "roll" | "warp";
	from: number;
	to: number;
	/** Ordered destinations, including the final destination. */
	path: number[];
}

export type MovementEvent =
	| { kind: "earth"; segment: "roll" | "warp"; amount: number }
	| { kind: "wormhole"; from: number; to: number }
	| { kind: "black-hole"; position: number }
	| { kind: "release"; reason: "doubles" | "fuel" | "automatic" }
	| { kind: "fuel"; amount: number }
	| { kind: "fuel-insufficient"; required: number; available: number }
	| { kind: "hold"; position: number; turns: number };

export interface Movement {
	playerId: string;
	start: number;
	end: number;
	segments: MovementSegment[];
	events: MovementEvent[];
}

export interface RollResult {
	state: GameState;
	dice: Dice;
	total: number;
	doubles: boolean;
	movement: Movement;
}

export type GameErrorCode =
	| "INVALID_PLAYER_COUNT"
	| "INVALID_DICE"
	| "INVALID_PHASE"
	| "NOT_TRAPPED"
	| "INSUFFICIENT_FUEL"
	| "INVALID_STATE";

export class GameRuleError extends Error {
	readonly code: GameErrorCode;

	constructor(code: GameErrorCode, message: string) {
		super(message);
		this.name = "GameRuleError";
		this.code = code;
	}
}
