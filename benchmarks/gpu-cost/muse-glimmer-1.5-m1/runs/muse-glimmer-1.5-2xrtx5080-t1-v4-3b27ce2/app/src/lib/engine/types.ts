export type SectorId =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

export type CornerId = "earth" | "wormhole-alpha" | "wormhole-beta" | "black-hole";
export type CardDeck = "anomaly" | "subspace";
/** [base, pair, outpost 1, outpost 2, outpost 3, starbase] */
export type RentTiers = readonly [number, number, number, number, number, number];

export interface SpaceBase {
	readonly index: number;
	readonly id: string;
	readonly name: string;
}

export interface PropertySpace extends SpaceBase {
	readonly kind: "property";
	readonly sector: SectorId;
	readonly price: number;
	readonly rentTiers: RentTiers;
}

export interface GalaxySpace extends SpaceBase {
	readonly kind: "galaxy";
	readonly rentTiers: RentTiers;
}

export interface CardSpace extends SpaceBase {
	readonly kind: "card";
	readonly deck: CardDeck;
}

export interface CornerSpace extends SpaceBase {
	readonly kind: "corner";
	readonly corner: CornerId;
}

export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

export interface Player {
	readonly id: number;
	readonly name: string;
	readonly hull: string;
	readonly color: string;
	readonly position: number;
	readonly credits: number;
	readonly inBlackHole: boolean;
	readonly blackHoleTurns: number;
}

export type DiceRoll = readonly [number, number];

export interface RollEvent {
	readonly type: "roll";
	readonly playerId: number;
	readonly dice: DiceRoll;
	readonly from: number;
	readonly landedOn: number;
	readonly finalPosition: number;
	readonly earthGrants: number;
	readonly warpedFrom: number | null;
	readonly trapped: boolean;
	readonly escapedByDoubles: boolean;
	readonly autoPaidEscape: boolean;
	readonly blackHoleTurns: number;
}

export interface PayEscapeEvent {
	readonly type: "pay-escape";
	readonly playerId: number;
	readonly cost: number;
}

export interface TurnEndedEvent {
	readonly type: "turn-ended";
	readonly nextPlayerIndex: number;
}

export type GameEvent = RollEvent | PayEscapeEvent | TurnEndedEvent;

export interface GameState {
	readonly players: readonly Player[];
	readonly currentPlayerIndex: number;
	readonly hasRolled: boolean;
	readonly lastDice: DiceRoll | null;
	readonly events: readonly GameEvent[];
}
