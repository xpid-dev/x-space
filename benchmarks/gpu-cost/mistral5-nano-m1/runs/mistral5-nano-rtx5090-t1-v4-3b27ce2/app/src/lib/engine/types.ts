export type PlayerCount = 2 | 3 | 4;

export type HullKind = "vanguard" | "cassini" | "helios" | "aegis";

export type SectorGroup =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

export type CornerKind = "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";

export interface SpaceBase {
	index: number;
	name: string;
	color: string;
}

export interface PropertySpace extends SpaceBase {
	kind: "property";
	group: SectorGroup;
	price: number;
	/** Base rent, three Outpost tiers, then Starbase. */
	rents: readonly [number, number, number, number, number];
}

export interface GalaxySpace extends SpaceBase {
	kind: "galaxy";
	price: number;
	/** Base rent, three Outpost tiers, then Starbase. */
	rents: readonly [number, number, number, number, number];
}

export interface CardSpace extends SpaceBase {
	kind: "card";
	deck: "anomaly" | "transmission";
}

export interface CornerSpace extends SpaceBase {
	kind: "corner";
	corner: CornerKind;
}

export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

export interface DiceResult {
	first: number;
	second: number;
	total: number;
	doubles: boolean;
}

export type PlayerStatus = { kind: "active" } | { kind: "black-hole"; failedRolls: number };

export interface Player {
	id: string;
	callsign: string;
	hull: HullKind;
	color: string;
	position: number;
	credits: number;
	status: PlayerStatus;
}

export type BlackHoleOutcome = "trapped" | "escape-pending" | "insufficient-funds";

export type TurnPhase =
	| { kind: "ready" }
	| { kind: "awaiting-end" }
	| { kind: "black-hole"; outcome: BlackHoleOutcome };

export interface MoveRecord {
	playerId: string;
	dice: DiceResult;
	/** Tiles crossed before any wormhole transit, excluding the starting tile. */
	normalPath: readonly number[];
	/** Tiles crossed by the single wormhole transit, excluding its entry tile. */
	warpPath: readonly number[];
	landingIndex: number;
	finalPosition: number;
	earthGranted: boolean;
	warp: { from: number; to: number } | null;
	captured: boolean;
	escape: "none" | "doubles" | "paid" | "auto";
}

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	turnPhase: TurnPhase;
	lastRoll: DiceResult | null;
	lastMove: MoveRecord | null;
	/** Serializable PRNG state; the pure one-argument roll API advances it immutably. */
	rngState: number;
}
