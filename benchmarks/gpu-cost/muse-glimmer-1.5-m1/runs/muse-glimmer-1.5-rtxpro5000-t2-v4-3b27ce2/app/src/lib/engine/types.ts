export type HullId = "vanguard" | "cassini" | "helios" | "aegis";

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

export type SpaceKind =
	| "earth"
	| "wormhole"
	| "blackhole"
	| "property"
	| "galaxy"
	| "anomaly"
	| "subspace";

export interface BaseSpace {
	index: number;
	kind: SpaceKind;
	name: string;
}

export interface CornerSpace extends BaseSpace {
	kind: "earth" | "wormhole" | "blackhole";
	/** Wormhole destination index; present only for wormholes. */
	destination?: number;
}

export interface PropertySpace extends BaseSpace {
	kind: "property";
	colorGroup: string;
	basePrice: number;
	/** [base, pair-bonus (2x), outpost 1, outpost 2, outpost 3, starbase] */
	rentTiers: number[];
}

export interface GalaxySpace extends BaseSpace {
	kind: "galaxy";
	basePrice: number;
	/** Rent by number of galaxies owned, index 0 = one galaxy. */
	rentTiers: number[];
}

export interface CardSpace extends BaseSpace {
	kind: "anomaly" | "subspace";
}

export type Space = CornerSpace | PropertySpace | GalaxySpace | CardSpace;

export interface DiceRoll {
	dice: [number, number];
	total: number;
	doubles: boolean;
}

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	dice: DiceRoll | null;
	turnCount: number;
}

export type DiceRoller = () => [number, number];

export interface RollResult {
	state: GameState;
	dice: DiceRoll;
	/** Spaces stepped through, excluding the starting space and excluding any warp jump. */
	path: number[];
	/** Wormhole entry space if the final landing warped, else null. */
	warpedFrom: number | null;
	earthGrant: number;
	/** True when the player ends the roll trapped in the Black Hole. */
	trapped: boolean;
	/** True when a trapped player freed via doubles and moved. */
	escaped: boolean;
	/** True when the 3rd trapped roll auto-paid 50 CR and freed in place. */
	autoPaid: boolean;
}
