export type PlayerCount = 2 | 3 | 4;

export type HullId = "vanguard" | "cassini" | "helios" | "aegis";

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

export interface CornerSpace {
	readonly index: number;
	readonly kind: "corner";
	readonly name: string;
	readonly corner: "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";
}

export interface PropertySpace {
	readonly index: number;
	readonly kind: "property";
	readonly name: string;
	readonly sector: SectorId;
	readonly price: number;
	readonly rentTiers: readonly number[];
}

export interface GalaxySpace {
	readonly index: number;
	readonly kind: "galaxy";
	readonly name: string;
	/** Compact label for narrow tiles (longest word > 8 chars at legible size). */
	readonly shortName?: string;
	readonly price: number;
	readonly rentTiers: readonly number[];
}

export interface CardSpace {
	readonly index: number;
	readonly kind: "card";
	readonly name: string;
	/** Compact label for narrow tiles (longest word > 8 chars at legible size). */
	readonly shortName?: string;
	readonly deck: CardDeck;
}

export type Space = CornerSpace | PropertySpace | GalaxySpace | CardSpace;

export interface Player {
	readonly id: number;
	readonly name: string;
	readonly hull: HullId;
	readonly color: string;
	readonly position: number;
	readonly credits: number;
	readonly inBlackHole: boolean;
	readonly blackHoleTurns: number;
}

export type Phase = "awaiting-roll" | "awaiting-end-turn";

export interface GameState {
	readonly players: readonly Player[];
	readonly currentPlayerIndex: number;
	readonly phase: Phase;
	readonly lastRoll?: readonly [number, number];
	readonly log: readonly string[];
}

export interface RosterEntry {
	readonly name: string;
	readonly hull: HullId;
	readonly color: string;
}
