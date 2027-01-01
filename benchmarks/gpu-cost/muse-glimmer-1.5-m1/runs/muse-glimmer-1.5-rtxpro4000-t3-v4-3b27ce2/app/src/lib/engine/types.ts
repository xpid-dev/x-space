/** Pure domain types for Space Monopoly. Zero Svelte / DOM imports. */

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

export interface Player {
	id: number;
	name: string;
	color: string;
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

interface BaseSpace {
	index: number;
	name: string;
}

/** Purchasable planet/moon. `rentTiers` = [base, 1 Outpost, 2 Outposts, 3 Outposts, Starbase]. */
export interface PropertySpace extends BaseSpace {
	kind: "property";
	sector: SectorId;
	price: number;
	rentTiers: readonly number[];
}

/** Warp-gate galaxy. `rentTiers` = [1, 2, 3, 4 galaxies owned, Starbase]. */
export interface GalaxySpace extends BaseSpace {
	kind: "galaxy";
	price: number;
	rentTiers: readonly number[];
}

export interface CardSpace extends BaseSpace {
	kind: "card";
	deck: "anomaly" | "subspace";
}

export type CornerKind = "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";

export interface CornerSpace extends BaseSpace {
	kind: "corner";
	corner: CornerKind;
}

export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;
