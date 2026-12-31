export type PlayerCount = 2 | 3 | 4;

export type HullId = "vanguard" | "cassini" | "helios" | "aegis";

export type ColorGroup =
	| "Inner Rock"
	| "Red Frontier"
	| "Asteroid Belt"
	| "Jovian System"
	| "Ringed Sector"
	| "Ice Giants"
	| "Kuiper Edge"
	| "Home Orbit";

export type Sector =
	| ColorGroup
	| "earth"
	| "wormhole"
	| "black-hole"
	| "galaxy"
	| "anomaly"
	| "transmission";

export interface SpaceBase {
	index: number;
	name: string;
	sector: Sector;
	color: string;
	price: number;
	/** Base rent followed by Outpost 1–3 and Starbase tiers. */
	rents: readonly number[];
}

export interface PropertySpace extends SpaceBase {
	kind: "property";
	colorGroup: ColorGroup;
}

export interface GalaxySpace extends SpaceBase {
	kind: "galaxy";
}

export interface CardSpace extends SpaceBase {
	kind: "card";
	deck: "anomaly" | "transmission";
}

export interface CornerSpace extends SpaceBase {
	kind: "corner";
	corner: "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";
}

export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

export interface Player {
	id: number;
	callsign: string;
	hull: HullId;
	livery: string;
	position: number;
	credits: number;
	inBlackHole: boolean;
	blackHoleTurns: number;
}

export interface DiceRoll {
	first: number;
	second: number;
	total: number;
	doubles: boolean;
}

export type Rng = () => number;

export type TurnState =
	| { phase: "awaiting-roll" }
	| { phase: "awaiting-end"; roll: DiceRoll }
	| { phase: "escape-choice"; roll: DiceRoll; autoPayFailed: boolean };

export interface GameState {
	players: readonly Player[];
	currentPlayerIndex: number;
	round: number;
	turn: TurnState;
}

export type MovementLeg = "roll" | "escape" | "warp";

export interface MovementStep {
	index: number;
	leg: MovementLeg;
	earthGrant: boolean;
}

export type MovementEvent =
	| { type: "earth"; index: 0; amount: 200 }
	| { type: "warp"; from: 7 | 21; to: 7 | 21 }
	| { type: "black-hole"; index: 14 }
	| { type: "escape"; method: "doubles" | "paid" | "auto"; cost: number };

export interface EscapeDetails {
	method: "doubles" | "paid" | "auto";
	cost: number;
}

export interface RollResult {
	state: GameState;
	dice: DiceRoll;
	/** Every traversed space, including the wormhole exit leg. */
	path: readonly MovementStep[];
	events: readonly MovementEvent[];
	from: number;
	to: number;
	escape?: EscapeDetails;
}
