export type CornerId = "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";
export type CardDeck = "anomaly" | "subspace";

export interface BaseSpace {
	index: number;
	id: string;
	name: string;
}

export interface CornerSpace extends BaseSpace {
	kind: "corner";
	cornerId: CornerId;
}

export interface PropertySpace extends BaseSpace {
	kind: "property";
	sector: string;
	/** Sector ribbon color (CSS token variable name, e.g. `--sector-inner-rock`). */
	sectorColor: string;
	price: number;
	/** Rent for [base, 1 outpost, 2 outposts, 3 outposts]. */
	rent: [number, number, number, number];
	/** Rent with a Starbase (requires both properties in the pair, M2). */
	starbaseRent: number;
}

export interface GalaxySpace extends BaseSpace {
	kind: "galaxy";
	/** Rent by number of galaxies owned: [1, 2, 3, 4]. */
	rentByGalaxyCount: [number, number, number, number];
}

export interface CardSpace extends BaseSpace {
	kind: CardDeck;
	deck: CardDeck;
}

export type Space = CornerSpace | PropertySpace | GalaxySpace | CardSpace;

export interface FleetDef {
	id: string;
	name: string;
	hull: string;
	color: string;
}

export const FLEETS: FleetDef[] = [
	{ id: "vanguard", name: "Vanguard", hull: "Delta-wing interceptor", color: "#4be1ff" },
	{ id: "cassini", name: "Cassini", hull: "Dish-array probe", color: "#4fe3a5" },
	{ id: "helios", name: "Helios", hull: "Twin-nacelle clipper", color: "#ffb84d" },
	{ id: "aegis", name: "Aegis", hull: "Hexagonal cruiser", color: "#8f7bff" },
];

export interface Player {
	id: string;
	name: string;
	hull: string;
	color: string;
	position: number;
	credits: number;
	inBlackHole: boolean;
	blackHoleTurns: number;
}

export interface MoveRecord {
	playerIndex: number;
	from: number;
	/** Every stepped index plus the warp destination (empty for a trapped failed roll). */
	path: number[];
	/** Null only for a voluntary Black Hole payment (no dice were rolled). */
	dice: [number, number] | null;
	passedEarth: boolean;
	warp: { from: number; to: number } | null;
	/** True when the player remains trapped in the Black Hole after this action. */
	trapped: boolean;
	escaped: "doubles" | "paid" | null;
}

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	lastRoll: [number, number] | null;
	lastMove: MoveRecord | null;
}

export const STARTING_CREDITS = 1500;
export const EARTH_GRANT = 200;
export const BLACK_HOLE_ESCAPE_COST = 50;
export const BOARD_SIZE = 28;
