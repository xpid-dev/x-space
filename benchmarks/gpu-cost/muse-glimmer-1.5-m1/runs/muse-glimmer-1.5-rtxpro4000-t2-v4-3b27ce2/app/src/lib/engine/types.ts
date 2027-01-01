export type SectorId =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

export type HullId = "vanguard" | "cassini" | "helios" | "aegis";

export interface PropertySpace {
	index: number;
	name: string;
	kind: "property";
	group: SectorId;
	price: number;
	/** Rent tiers: base, pair-bonus, outpost x1, outpost x2 (M2 owns scaling). */
	rent: [number, number, number, number];
}

export interface GalaxySpace {
	index: number;
	name: string;
	kind: "galaxy";
	price: number;
}

export type CardDeck = "anomaly" | "subspace";

export interface CardSpace {
	index: number;
	name: string;
	kind: "card";
	deck: CardDeck;
}

export type CornerId = "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";

export interface CornerSpace {
	index: number;
	name: string;
	kind: "corner";
	corner: CornerId;
}

export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

export interface Player {
	id: number;
	name: string;
	hull: HullId;
	position: number;
	credits: number;
	inBlackHole: boolean;
	blackHoleTurns: number;
}

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
}

export type DicePair = readonly [number, number];

export interface RollResult {
	dice: DicePair;
	total: number;
	/** Every visited index in order, including warp destination; [pos] when stay-put. */
	path: number[];
	passedEarth: boolean;
	earthPayouts: number;
	warped: { from: number; to: number } | null;
	trapped: boolean;
	escaped: boolean;
	autoPaid: boolean;
}
