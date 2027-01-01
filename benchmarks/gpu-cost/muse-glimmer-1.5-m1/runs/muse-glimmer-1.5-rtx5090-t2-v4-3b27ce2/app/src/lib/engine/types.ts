export type HullId = "vanguard" | "cassini" | "helios" | "aegis";

export type SectorGroup =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

export type CornerId = "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";
export type CardDeck = "Cosmic Anomaly" | "Subspace Transmission";

export interface CornerSpace {
	index: number;
	kind: "corner";
	name: string;
	corner: CornerId;
}

export interface PropertySpace {
	index: number;
	kind: "property";
	name: string;
	price: number;
	baseRent: number;
	/** Length 5: base, 1 outpost, 2 outposts, 3 outposts, starbase. Display-only in M1. */
	rentTiers: number[];
	group: SectorGroup;
}

export interface GalaxySpace {
	index: number;
	kind: "galaxy";
	name: string;
	price: number;
	baseRent: number;
	/** Length 5: base, then escalating tiers. Display-only in M1. */
	rentTiers: number[];
}

export interface CardSpace {
	index: number;
	kind: "anomaly" | "subspace";
	name: string;
	deck: CardDeck;
}

export type Space = CornerSpace | PropertySpace | GalaxySpace | CardSpace;

export interface Player {
	id: number;
	callsign: string;
	hull: HullId;
	color: string;
	position: number;
	credits: number;
	inBlackHole: boolean;
	blackHoleTurns: number;
}

export interface MoveTrace {
	playerId: number;
	from: number;
	/** Dice-step path only (each intermediate index, incl. final dice landing), excluding any warp. */
	steps: number[];
	dice: [number, number];
	warpedTo?: number;
	earthGrant: boolean;
	/** Still trapped after this roll. */
	trapped: boolean;
	/** Freed by doubles or by auto-pay on this roll. */
	escaped: boolean;
}

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	hasRolled: boolean;
	lastRoll: [number, number] | null;
	lastMove: MoveTrace | null;
}
