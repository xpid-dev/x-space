export type CornerId = "earth" | "wormhole-alpha" | "wormhole-beta" | "black-hole";
export type CardDeck = "anomaly" | "subspace";

export interface CornerSpace {
	kind: "corner";
	index: number;
	name: string;
	corner: CornerId;
}

export interface PropertySpace {
	kind: "property";
	index: number;
	name: string;
	groupId: string;
	groupName: string;
	/** CSS variable name for the sector ribbon, e.g. `--sector-inner-rock`. */
	sectorVar: string;
	price: number;
	baseRent: number;
	/** Provisional [base, 2x, 3x, 5x]; Milestone 2 owns rent scaling. Inert in M1. */
	rentTiers: [number, number, number, number];
}

export interface GalaxySpace {
	kind: "galaxy";
	index: number;
	name: string;
	price: number;
	baseRent: number;
	rentTiers: [number, number, number, number];
}

export interface CardSpace {
	kind: "card";
	index: number;
	name: string;
	deck: CardDeck;
}

export type Space = CornerSpace | PropertySpace | GalaxySpace | CardSpace;

export type HullClass = "Vanguard" | "Cassini" | "Helios" | "Aegis";

export interface Player {
	id: string;
	name: string;
	hull: HullClass;
	/** CSS color used for the ship token livery. */
	livery: string;
	position: number;
	credits: number;
	inBlackHole: boolean;
	blackHoleTurns: number;
}

export interface MoveEvent {
	playerId: string;
	from: number;
	/** Dice steps only (never warp steps), in order. Empty for a trapped failed roll. */
	path: number[];
	/** Entry wormhole index when a warp occurred; destination is (warpedFrom + 14) % 28. */
	warpedFrom?: number;
	/** +200 grants: dice steps landing on 0 plus the warp leg passing 0. */
	earthGrants: number;
}

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	round: number;
	hasRolled: boolean;
	lastRoll: { dice: [number, number]; total: number } | null;
	lastMove: MoveEvent | null;
}
