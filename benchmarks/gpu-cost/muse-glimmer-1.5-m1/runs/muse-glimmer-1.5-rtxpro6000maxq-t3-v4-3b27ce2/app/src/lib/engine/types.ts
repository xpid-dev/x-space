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
export type DeckId = "anomaly" | "subspace";
export type CornerId = "earth" | "wormhole-alpha" | "wormhole-beta" | "black-hole";

export interface PropertySpace {
	kind: "property";
	id: number;
	name: string;
	group: SectorGroup;
	price: number;
	/** Rent tiers: [base, pair bonus, 1 outpost, 2 outposts, 3 outposts]. */
	rent: number[];
}

export interface GalaxySpace {
	kind: "galaxy";
	id: number;
	name: string;
	price: number;
	/** Rent by galaxies owned: [1, 2, 3, 4] padded to 5 tiers for UI uniformity. */
	rent: number[];
}

export interface CardSpace {
	kind: "card";
	id: number;
	name: string;
	deck: DeckId;
}

export interface CornerSpace {
	kind: "corner";
	id: number;
	name: string;
	corner: CornerId;
}

export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

export interface Player {
	id: number;
	name: string;
	hull: HullId;
	livery: string;
	position: number;
	credits: number;
	inBlackHole: boolean;
	blackHoleTurns: number;
}

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	dice: [number, number] | null;
	round: number;
}

export type MoveEventKind =
	| "dice"
	| "earth-grant"
	| "wormhole"
	| "black-hole-capture"
	| "black-hole-escape"
	| "trapped"
	| "paid-escape";

export interface MoveEvent {
	kind: MoveEventKind;
	message: string;
	from?: number;
	to?: number;
	amount?: number;
}

export interface MoveResult {
	state: GameState;
	roll: [number, number];
	/** Every intermediate tile visited, in order, plus warp destination if any. */
	path: number[];
	events: MoveEvent[];
}
