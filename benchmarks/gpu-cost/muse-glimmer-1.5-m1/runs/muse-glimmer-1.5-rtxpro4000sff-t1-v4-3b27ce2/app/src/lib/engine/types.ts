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

export type SpaceKind =
	| "property"
	| "galaxy"
	| "anomaly"
	| "subspace"
	| "earth"
	| "wormhole"
	| "blackhole";

export interface BaseSpace {
	index: number;
	name: string;
	kind: SpaceKind;
}

export interface PropertySpace extends BaseSpace {
	kind: "property";
	colorGroup: SectorId;
	basePrice: number;
	/** [base, 1 outpost, 2 outposts, 3 outposts, starbase] — provisional M1 rents. */
	rentTiers: readonly [number, number, number, number, number];
}

export interface GalaxySpace extends BaseSpace {
	kind: "galaxy";
	basePrice: number;
	/** Rent by number of galaxies owned, indexed 0..3 (1–4 galaxies). */
	rentByGalaxies: readonly [number, number, number, number];
}

export interface CardSpace extends BaseSpace {
	kind: "anomaly" | "subspace";
	deck: "anomaly" | "subspace";
}

export interface EarthSpace extends BaseSpace {
	kind: "earth";
}

export interface WormholeSpace extends BaseSpace {
	kind: "wormhole";
	warpTarget: 7 | 21;
}

export interface BlackHoleSpace extends BaseSpace {
	kind: "blackhole";
}

export type Space =
	| PropertySpace
	| GalaxySpace
	| CardSpace
	| EarthSpace
	| WormholeSpace
	| BlackHoleSpace;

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

export type TurnPhase = "awaitingRoll" | "awaitingEndTurn";

export interface MoveRecord {
	playerId: number;
	dice: readonly [number, number];
	/**
	 * Stepped ring indices after the start position, in travel order.
	 * Excludes the start index and excludes a warp destination (warp is a
	 * separate FX beat, not a stepped hop). Empty when the ship did not move
	 * (failed trapped roll, paid escape).
	 */
	path: readonly number[];
	passedEarth: boolean;
	warpedFrom: 7 | 21 | null;
	trapped: boolean;
	escaped: boolean;
	earthGrant: number;
	/** True when the 3rd failed trapped roll auto-paid 50 CR to escape. */
	autoPaid: boolean;
}

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	turnPhase: TurnPhase;
	lastRoll: readonly [number, number] | null;
	lastMove: MoveRecord | null;
}

export const BOARD_SIZE = 28;
export const EARTH_GRANT = 200;
export const STARTING_CREDITS = 1500;
export const BLACK_HOLE_ESCAPE_COST = 50;
export const BLACK_HOLE_MAX_TURNS = 3;

/** Canonical fleet table — single source for setup UI and ship tokens. */
export interface HullDef {
	id: HullId;
	label: string;
	color: string;
	callsign: string;
}

export const HULLS: readonly HullDef[] = [
	{ id: "vanguard", label: "Vanguard", color: "#4be1ff", callsign: "Vega" },
	{ id: "cassini", label: "Cassini", color: "#4fe3a5", callsign: "Orin" },
	{ id: "helios", label: "Helios", color: "#ffb84d", callsign: "Ilya" },
	{ id: "aegis", label: "Aegis", color: "#ff5c77", callsign: "Sable" },
] as const;

export const SECTOR_LABELS: Record<SectorId, string> = {
	"inner-rock": "Inner Rock",
	"red-frontier": "Red Frontier",
	"asteroid-belt": "Asteroid Belt",
	"jovian-system": "Jovian System",
	"ringed-sector": "Ringed Sector",
	"ice-giants": "Ice Giants",
	"kuiper-edge": "Kuiper Edge",
	"home-orbit": "Home Orbit",
};
