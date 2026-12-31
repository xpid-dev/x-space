export type PlayerCount = 2 | 3 | 4;

export type Dice = readonly [number, number];

export type HullClass = "vanguard" | "cassini" | "helios" | "aegis";

export interface FleetBlueprint {
	readonly callsign: string;
	readonly hull: HullClass;
	readonly livery: string;
}

export const FLEET_BLUEPRINTS = [
	{ callsign: "VANGUARD-1", hull: "vanguard", livery: "#4be1ff" },
	{ callsign: "CASSINI-2", hull: "cassini", livery: "#ffb84d" },
	{ callsign: "HELIOS-3", hull: "helios", livery: "#8f7bff" },
	{ callsign: "AEGIS-4", hull: "aegis", livery: "#4fe3a5" },
] as const satisfies readonly FleetBlueprint[];

export type SectorId =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

export type AccentId =
	| SectorId
	| "earth"
	| "wormhole"
	| "black-hole"
	| "galaxy"
	| "anomaly"
	| "transmission";

export type RentTiers = readonly [number, number, number, number, number];
export type GalaxyRents = readonly [number, number, number, number];

interface BaseSpace {
	readonly index: number;
	readonly name: string;
	readonly accent: AccentId;
	readonly readout: string;
}

export interface PropertySpace extends BaseSpace {
	readonly kind: "property";
	readonly sector: SectorId;
	readonly price: number;
	readonly rents: RentTiers;
}

export interface GalaxySpace extends BaseSpace {
	readonly kind: "galaxy";
	readonly price: number;
	readonly rents: GalaxyRents;
}

export type CardDeck = "anomaly" | "transmission";

export interface CardSpace extends BaseSpace {
	readonly kind: "card";
	readonly deck: CardDeck;
}

export type CornerId = "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";

export interface CornerSpace extends BaseSpace {
	readonly kind: "corner";
	readonly corner: CornerId;
}

export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

export interface Player {
	readonly id: number;
	readonly callsign: string;
	readonly hull: HullClass;
	readonly livery: string;
	readonly position: number;
	readonly credits: number;
	readonly inBlackHole: boolean;
	readonly blackHoleTurns: number;
}

export type TurnPhase = "awaiting-roll" | "awaiting-end-turn" | "black-hole-choice";

export type EscapeResult =
	| "none"
	| "doubles"
	| "paid"
	| "auto-paid"
	| "pending"
	| "insufficient"
	| "declined";

export interface WarpReceipt {
	readonly from: number;
	readonly to: number;
	readonly path: readonly number[];
}

export interface MovementReceipt {
	readonly playerId: number;
	readonly from: number;
	readonly to: number;
	readonly dice: Dice;
	readonly path: readonly number[];
	readonly warp: WarpReceipt | null;
	readonly earthGrant: number;
	readonly fuelSpent: number;
	readonly captured: boolean;
	readonly blackHoleRoll: boolean;
	readonly escape: EscapeResult;
}

export interface GameState {
	readonly players: readonly Player[];
	readonly currentPlayerIndex: number;
	readonly round: number;
	readonly phase: TurnPhase;
	readonly lastRoll: Dice | null;
	readonly pendingRoll: Dice | null;
	readonly lastMovement: MovementReceipt | null;
}
