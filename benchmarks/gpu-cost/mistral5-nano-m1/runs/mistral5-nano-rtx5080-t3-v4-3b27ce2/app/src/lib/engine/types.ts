export type PlayerCount = 2 | 3 | 4;
export type Die = 1 | 2 | 3 | 4 | 5 | 6;
export interface DiceRoll {
	readonly a: Die;
	readonly b: Die;
}

export type SectorId =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

export interface SpaceBase {
	readonly index: number;
	readonly name: string;
	readonly accent: string;
	readonly price: number;
	readonly rent: readonly number[];
}

export interface PropertySpace extends SpaceBase {
	readonly type: "property";
	readonly sector: SectorId;
}

export interface GalaxySpace extends SpaceBase {
	readonly type: "galaxy";
}

export interface CardSpace extends SpaceBase {
	readonly type: "card";
	readonly deck: "anomaly" | "subspace";
}

export type CornerId = "earth" | "alpha" | "black-hole" | "beta";

export interface CornerSpace extends SpaceBase {
	readonly type: "corner";
	readonly corner: CornerId;
}

export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

export type HullClass = "vanguard" | "cassini" | "helios" | "aegis";

export interface Player {
	readonly id: number;
	readonly name: string;
	readonly hull: HullClass;
	readonly livery: string;
	readonly position: number;
	readonly credits: number;
	readonly inBlackHole: boolean;
	readonly blackHoleTurns: number;
}

export type TurnPhase = "rolling" | "escape";

export type MoveKind =
	| "normal"
	| "wormhole"
	| "black-hole-capture"
	| "black-hole-wait"
	| "fuel-escape";

export type EscapeReason = "doubles" | "auto-fuel" | "paid-fuel";

export interface LastMove {
	readonly playerId: number;
	readonly turnId: number;
	readonly dice: DiceRoll | null;
	readonly origin: number;
	/** Complete ring path, including every step of a wormhole warp. */
	readonly path: readonly number[];
	/** Empty for ordinary movement; contains the 14 warp steps for wormholes. */
	readonly warpPath: readonly number[];
	readonly destination: number;
	readonly kind: MoveKind;
	readonly earthGrants: number;
	readonly fuelPaid: number;
	readonly escapeReason: EscapeReason | null;
}

export interface GameState {
	readonly players: readonly Player[];
	readonly currentPlayerIndex: number;
	readonly round: number;
	readonly phase: TurnPhase;
	readonly turnId: number;
	readonly lastMove: LastMove | null;
}
