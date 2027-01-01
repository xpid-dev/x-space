export type PlayerId = 0 | 1 | 2 | 3;

export type HullId = "vanguard" | "cassini" | "helios" | "aegis";

/** Fixed hull assignment order for player 0..3. */
export const HULL_ORDER: readonly HullId[] = ["vanguard", "cassini", "helios", "aegis"];

export const HULL_LABEL: Record<HullId, string> = {
	vanguard: "Vanguard",
	cassini: "Cassini",
	helios: "Helios",
	aegis: "Aegis",
};

export type SectorId =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

export const SECTOR_LABEL: Record<SectorId, string> = {
	"inner-rock": "Inner Rock",
	"red-frontier": "Red Frontier",
	"asteroid-belt": "Asteroid Belt",
	"jovian-system": "Jovian System",
	"ringed-sector": "Ringed Sector",
	"ice-giants": "Ice Giants",
	"kuiper-edge": "Kuiper Edge",
	"home-orbit": "Home Orbit",
};

export type SpaceKind = "corner" | "property" | "galaxy" | "card";

export interface BaseSpace {
	index: number;
	kind: SpaceKind;
	name: string;
	/** Sector identity for properties; for corners/cards/galaxies, the sector the space belongs to. */
	sector: SectorId;
	/** Short bespoke emblem key rendered by the view layer. */
	emblem: string;
}

export interface PropertySpace extends BaseSpace {
	kind: "property";
	price: number;
	/** 4 tiers: [base, 1 Outpost, 2 Outposts, 3 Outposts / Starbase]. */
	rent: readonly [number, number, number, number];
}

export interface GalaxySpace extends BaseSpace {
	kind: "galaxy";
	/** Indexed by galaxies owned minus one: rent[owned - 1] for owned in 1..4. */
	rent: readonly [number, number, number, number];
}

export interface CardSpace extends BaseSpace {
	kind: "card";
	deck: "anomaly" | "subspace";
}

export type CornerId = "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";

export interface CornerSpace extends BaseSpace {
	kind: "corner";
	corner: CornerId;
}

export type BoardSpace = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

export interface Player {
	id: PlayerId;
	hull: HullId;
	name: string;
	position: number;
	credits: number;
	inBlackHole: boolean;
	blackHoleTurns: number;
}

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	lastRoll: [number, number] | null;
	/** True once the current player has consumed their turn (roll or paid escape). */
	hasRolled: boolean;
}

export type GameEvent =
	| { type: "dice"; roll: [number, number] }
	| { type: "passed-earth"; playerId: PlayerId }
	| { type: "warped"; playerId: PlayerId; from: number; to: number }
	| { type: "trapped"; playerId: PlayerId }
	| { type: "escaped"; playerId: PlayerId; via: "doubles" | "payment" }
	| { type: "escape-rejected"; playerId: PlayerId; reason: "not-doubles" };

export interface RollOutcome {
	state: GameState;
	roll: [number, number];
	/**
	 * Every intermediate space the view must step through, excluding the start.
	 * Dice hops first, then the warp destination (single hop) if warped.
	 * Empty for failed trapped rolls (no movement).
	 */
	path: number[];
	events: GameEvent[];
}
