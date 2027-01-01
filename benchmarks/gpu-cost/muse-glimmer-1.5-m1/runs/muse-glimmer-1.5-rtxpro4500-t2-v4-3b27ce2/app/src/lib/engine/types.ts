export type HullId = "vanguard" | "cassini" | "helios" | "aegis";
export type DeckId = "anomaly" | "subspace";
export type CornerId = "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";
export type SectorId =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

interface BaseSpace {
	index: number;
	name: string;
	kind: string;
}

export interface PropertySpace extends BaseSpace {
	kind: "property";
	sectorId: SectorId;
	price: number;
	/** [base, pair-bonus base, outpost 1, outpost 2, outpost 3/starbase-ready] — M2 refines. */
	rentTiers: readonly [number, number, number, number, number];
}

export interface GalaxySpace extends BaseSpace {
	kind: "galaxy";
	price: number;
}

export interface CardSpace extends BaseSpace {
	kind: "card";
	deck: DeckId;
	price: null;
}

export interface CornerSpace extends BaseSpace {
	kind: "corner";
	cornerId: CornerId;
	price: null;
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

export interface RollEvent {
	playerId: number;
	dice: readonly [number, number];
	total: number;
	from: number;
	/** Final settled position after dice movement and any warp. */
	to: number;
	/** Pre-warp dice steps (each entry is a ring index stepped on). Empty when trapped and staying. */
	dicePath: readonly number[];
	warp: { from: number; to: number } | null;
	earthPayout: boolean;
	trapped: "entered" | "escaped-doubles" | "escaped-payment" | "stayed" | null;
	/** Net credit change from this roll (Earth +200 and/or auto-pay -50). */
	creditsDelta: number;
}

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	lastEvent: RollEvent | null;
}
