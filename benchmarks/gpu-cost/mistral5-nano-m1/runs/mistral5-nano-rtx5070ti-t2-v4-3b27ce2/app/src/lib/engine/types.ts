export type PlayerCount = 2 | 3 | 4;
export type Die = 1 | 2 | 3 | 4 | 5 | 6;
export type Hull = "vanguard" | "cassini" | "helios" | "aegis";
export type Livery = "ion" | "mint" | "amber" | "violet";

export interface DiceRoll {
	readonly first: Die;
	readonly second: Die;
	readonly total: number;
	readonly doubles: boolean;
}

export type DiceRoller = () => number;

export interface Player {
	readonly id: number;
	readonly callsign: string;
	readonly hull: Hull;
	readonly livery: Livery;
	readonly credits: number;
	readonly position: number;
	readonly inBlackHole: boolean;
	readonly blackHoleTurns: number;
}

export type Sector =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

interface SpaceBase {
	readonly index: number;
	readonly name: string;
	readonly color: string;
}

export interface PropertySpace extends SpaceBase {
	readonly kind: "property";
	readonly sector: Sector;
	readonly price: number;
	readonly rent: readonly [number, number, number, number, number];
}

export interface GalaxySpace extends SpaceBase {
	readonly kind: "galaxy";
	readonly sector: Sector;
	readonly price: number;
	readonly rent: readonly [number, number, number, number];
}

export interface CardSpace extends SpaceBase {
	readonly kind: "card";
	readonly cardType: "anomaly" | "transmission";
	readonly readout: string;
}

export type CornerSpace = SpaceBase &
	(
		| { readonly kind: "corner"; readonly corner: "earth"; readonly grant: number }
		| {
				readonly kind: "corner";
				readonly corner: "wormhole";
				readonly wormhole: "alpha" | "beta";
				readonly destination: number;
		  }
		| {
				readonly kind: "corner";
				readonly corner: "black-hole";
				readonly fuelCost: number;
		  }
	);

export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

export interface WormholeTrace {
	readonly entry: number;
	readonly exit: number;
}

export interface CaptureTrace {
	readonly space: number;
	readonly blackHoleTurns: number;
}

export interface FuelTrace {
	readonly amount: number;
	readonly source: "manual" | "auto";
}

interface MoveTraceBase {
	readonly playerId: number;
	readonly from: number;
	readonly path: readonly number[];
	readonly destination: number;
	readonly earthGrants: number;
	readonly wormhole: WormholeTrace | null;
	readonly capture: CaptureTrace | null;
	readonly release: "doubles" | null;
	readonly fuel: FuelTrace | null;
}

export type MoveTrace = MoveTraceBase &
	(
		| { readonly kind: "move" }
		| { readonly kind: "held"; readonly reason: "black-hole" }
		| { readonly kind: "paid"; readonly reason: "fuel" }
	);

export interface GameState {
	readonly players: readonly Player[];
	readonly currentPlayerIndex: number;
	readonly awaitingEndTurn: boolean;
	readonly lastRoll: DiceRoll | null;
	readonly lastMove: MoveTrace | null;
}
