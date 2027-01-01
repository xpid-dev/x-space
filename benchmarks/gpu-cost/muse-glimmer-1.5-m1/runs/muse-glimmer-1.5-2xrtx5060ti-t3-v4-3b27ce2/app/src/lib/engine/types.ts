import type { HullId } from "../fleet.js";

export const BOARD_SIZE = 28;

export type CornerId = "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";

export interface BaseSpace {
	index: number;
	name: string;
}

export interface CornerSpace extends BaseSpace {
	kind: "corner";
	corner: CornerId;
}

export interface PropertySpace extends BaseSpace {
	kind: "property";
	group: string;
	price: number;
	/** Base, 1 Outpost, 2 Outposts, 3 Outposts, Starbase. Monotonic. */
	rentTiers: readonly number[];
}

export interface GalaxySpace extends BaseSpace {
	kind: "galaxy";
	group: string;
}

export interface CardSpace extends BaseSpace {
	kind: "anomaly" | "subspace";
	deck: "anomaly" | "subspace";
}

export type Space = CornerSpace | PropertySpace | GalaxySpace | CardSpace;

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

export interface RollResult {
	playerId: number;
	dice: readonly [number, number];
	total: number;
}

/** Record of one roll-and-move; the view choreography animates toward it. */
export interface MoveEvent {
	playerId: number;
	from: number;
	/** Dice landing before any wormhole warp (== from when trapped and no move). */
	steppedTo: number;
	warpFrom: number | null;
	warpTo: number | null;
	passedEarth: boolean;
	earthPayout: number;
	trapped: boolean;
	escaped: boolean;
	moved: boolean;
	dice: readonly [number, number];
	total: number;
}

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	round: number;
	lastRoll: RollResult | null;
	lastMove: MoveEvent | null;
}
