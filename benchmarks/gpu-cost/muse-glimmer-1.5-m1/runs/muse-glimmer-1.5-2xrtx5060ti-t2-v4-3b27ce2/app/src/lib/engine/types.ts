export type SpaceKind = "property" | "galaxy" | "card" | "corner";

export interface BaseSpace {
	index: number;
	name: string;
	kind: SpaceKind;
}

export interface PropertySpace extends BaseSpace {
	kind: "property";
	group: string;
	price: number;
	/** Rent tiers: base, 1 outpost, 2 outposts, 3 outposts, starbase. */
	rent: number[];
}

export interface GalaxySpace extends BaseSpace {
	kind: "galaxy";
	price: number;
	/** Rent indexed by galaxies owned minus one: rent[0] = 1 galaxy, rent[3] = 4. */
	rent: number[];
}

export interface CardSpace extends BaseSpace {
	kind: "card";
	deck: "anomaly" | "subspace";
}

export type CornerKind = "earth" | "wormhole-alpha" | "blackhole" | "wormhole-beta";

export interface CornerSpace extends BaseSpace {
	kind: "corner";
	corner: CornerKind;
}

export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

export interface Player {
	id: number;
	index: number;
	name: string;
	livery: number;
	position: number;
	credits: number;
	inBlackHole: boolean;
	blackHoleTurns: number;
	hasRolled: boolean;
}

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	round: number;
	dice: [number, number] | null;
}

export type DiceRoller = () => [number, number];
export type PlayerCount = 2 | 3 | 4;

export interface Livery {
	name: string;
	hull: "vanguard" | "cassini" | "helios" | "aegis";
	color: string;
}
