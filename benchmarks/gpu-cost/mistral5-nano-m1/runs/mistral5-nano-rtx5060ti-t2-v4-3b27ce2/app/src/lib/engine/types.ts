export const BOARD_SIZE = 28;
export const STARTING_CREDITS = 1_500;
export const EARTH_GRANT = 200;
export const BLACK_HOLE_FUEL = 50;

/** Canonical ring position. Runtime transitions validate the 0–27 invariant. */
export type SpaceIndex = number;

export type HullClass = "vanguard" | "cassini" | "helios" | "aegis";
export type SectorId =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit"
	| "galaxy"
	| "anomaly"
	| "transmission"
	| "earth"
	| "wormhole"
	| "black-hole";

export type CornerMechanic = "earth" | "wormhole-alpha" | "wormhole-beta" | "black-hole";
export type CardDeck = "anomaly" | "transmission";

interface SpaceBase {
	index: SpaceIndex;
	name: string;
	label: string;
	accent: string;
	colorGroup: SectorId;
}

export interface CornerSpace extends SpaceBase {
	kind: "corner";
	mechanic: CornerMechanic;
}

export interface PropertySpace extends SpaceBase {
	kind: "property";
	sector: Extract<
		SectorId,
		| "inner-rock"
		| "red-frontier"
		| "asteroid-belt"
		| "jovian-system"
		| "ringed-sector"
		| "ice-giants"
		| "kuiper-edge"
		| "home-orbit"
	>;
	price: number;
	/** Base rent, three Outpost tiers, then Starbase. */
	rentTiers: readonly number[];
}

export interface GalaxySpace extends SpaceBase {
	kind: "galaxy";
	price: number;
	/** Rent for owning 1, 2, 3, or 4 Galaxies respectively. */
	rents: readonly [number, number, number, number];
}

export interface CardSpace extends SpaceBase {
	kind: "card";
	deck: CardDeck;
}

export type Space = CornerSpace | PropertySpace | GalaxySpace | CardSpace;

export interface Player {
	id: number;
	name: string;
	hull: HullClass;
	color: string;
	position: SpaceIndex;
	credits: number;
	inBlackHole: boolean;
	blackHoleTurns: number;
}

export interface DiceRoll {
	first: number;
	second: number;
	total: number;
	doubles: boolean;
}

/** A DiceRoll is accepted for convenience, but its derived fields are recomputed. */
export type DiceInput = readonly [number, number] | { first: number; second: number } | DiceRoll;

export type TurnPhase = "ready" | "awaiting-end" | "awaiting-escape";
export type EscapeMethod = "doubles" | "fuel" | "auto-fuel";

export interface MovementStep {
	from: SpaceIndex;
	to: SpaceIndex;
}

export interface WarpReceipt {
	from: SpaceIndex;
	to: SpaceIndex;
	/** The fourteen clockwise positions crossed by the warp, including its exit. */
	path: SpaceIndex[];
	earthCrossed: boolean;
}

export type MovementEvent =
	| { type: "step"; from: SpaceIndex; to: SpaceIndex; stepIndex: number }
	| { type: "earth"; amount: number; stepIndex: number; duringWarp: boolean }
	| { type: "warp"; from: SpaceIndex; to: SpaceIndex }
	| { type: "black-hole"; position: SpaceIndex }
	| { type: "escape"; method: EscapeMethod; from: SpaceIndex; to: SpaceIndex }
	| { type: "hold"; position: SpaceIndex; turns: number };

export interface MovementReceipt {
	playerId: number;
	dice: DiceRoll;
	start: SpaceIndex;
	end: SpaceIndex;
	/** Normal tile hops only; a warp is represented separately, never as fake hops. */
	path: SpaceIndex[];
	steps: MovementStep[];
	events: MovementEvent[];
	warp: WarpReceipt | null;
	capture: boolean;
	escapeMethod: EscapeMethod | "none";
}

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	phase: TurnPhase;
	/** A trapped non-double roll remains pending until fuel is paid or the turn ends. */
	pendingRoll: DiceRoll | null;
	lastRoll: DiceRoll | null;
	receipt: MovementReceipt | null;
}
