export const BOARD_SIZE = 28;
export const STARTING_CREDITS = 1500;
export const EARTH_GRANT = 200;
export const BLACK_HOLE_FUEL_COST = 50;
export const WORMHOLE_WARP = 14;

export type HullId = "Vanguard" | "Cassini" | "Helios" | "Aegis";

export type SectorId =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

export type CornerId = "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";
export type CardKind = "anomaly" | "subspace";

export interface BaseSpace {
	index: number;
	name: string;
	kind: string;
}

export interface PropertySpace extends BaseSpace {
	kind: "property";
	group: SectorId;
	price: number;
	/** Base rent, then 1–3 Outposts, then Starbase (monotonic). */
	rentTiers: readonly [number, number, number, number, number];
}

export interface GalaxySpace extends BaseSpace {
	kind: "galaxy";
	price: number;
	/** Rent when owning 1, 2, 3, or 4 Galaxies. */
	rentByGalaxyCount: readonly [number, number, number, number];
}

export interface CardSpace extends BaseSpace {
	// Inline literal union: an aliased discriminant defeats TS narrowing here.
	kind: "anomaly" | "subspace";
}

export interface CornerSpace extends BaseSpace {
	kind: "corner";
	corner: CornerId;
}

export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

export interface Player {
	id: number;
	name: string;
	hull: HullId;
	color: string;
	position: number;
	credits: number;
	inBlackHole: boolean;
	blackHoleTurns: number;
}

export interface LastMove {
	dice: readonly [number, number];
	total: number;
	/** Every intermediate display position: base steps, then warp destination as one jump. Empty when staying trapped. */
	path: number[];
	passedEarth: boolean;
	/** Base-step Earth crossings plus warp crossings (21→7 counts once; 7→21 none). */
	earthGrants: number;
	warpedFrom: number | null;
	trapped: boolean;
	escaped: boolean;
	stayedInBlackHole: boolean;
	paidEscape: boolean;
	autoPaid: boolean;
}

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	turnCount: number;
	hasRolled: boolean;
	lastRoll: readonly [number, number] | null;
	lastMove: LastMove | null;
}
