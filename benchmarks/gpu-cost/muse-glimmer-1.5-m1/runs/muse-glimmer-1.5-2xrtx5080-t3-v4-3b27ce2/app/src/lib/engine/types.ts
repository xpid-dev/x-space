// Pure domain types for Space Monopoly. No Svelte/DOM imports.

export type SectorGroup =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

export type HullId = "vanguard" | "cassini" | "helios" | "aegis";

export type CardDeck = "anomaly" | "subspace";

export type CornerId = "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";

/** Property: rentTiers[0]=base, [1]=1 outpost, [2]=2 outposts, [3]=3 outposts. */
export type PropertySpace = {
	type: "property";
	group: SectorGroup;
	price: number;
	rentTiers: readonly [number, number, number, number];
};

export type GalaxySpace = {
	type: "galaxy";
	price: number;
	baseRent: number;
};

export type CardSpace = {
	type: "card";
	deck: CardDeck;
};

export type CornerSpace = {
	type: "corner";
	corner: CornerId;
};

export type SpaceKind = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

export interface Space {
	readonly index: number;
	readonly name: string;
	readonly kind: SpaceKind;
}

export interface Player {
	id: number;
	name: string;
	credits: number;
	position: number;
	inBlackHole: boolean;
	blackHoleTurns: number;
	hull: HullId;
	color: string;
}

export interface RollResult {
	d1: number;
	d2: number;
	total: number;
}

export type EscapeKind = "none" | "doubles" | "auto-pay" | "paid";

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	lastRoll: RollResult | null;
	/** Dice-step positions in order, excluding the start, excluding any warp target. Empty when a trapped player stays put. */
	lastPath: number[];
	/** Warp destination (21 or 7) when the dice landing warped, otherwise null. */
	lastWarp: number | null;
	lastEarthGrant: boolean;
	lastEscape: EscapeKind;
}
