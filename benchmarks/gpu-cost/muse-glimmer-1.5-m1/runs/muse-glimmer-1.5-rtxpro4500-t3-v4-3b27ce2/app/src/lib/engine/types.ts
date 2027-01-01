/** Pure domain types for Space Monopoly. No Svelte/DOM imports. */

export type SectorGroup =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

export interface PropertySpace {
	kind: "property";
	index: number;
	name: string;
	group: SectorGroup;
	price: number;
	/** Rent tiers: [base, 1 outpost, 2 outposts, 3 outposts]. */
	rent: number[];
}

export interface GalaxySpace {
	kind: "galaxy";
	index: number;
	name: string;
	price: number;
	/** Base rent; scaling with galaxy ownership lands in Milestone 2. */
	rent: number;
}

export interface CardSpace {
	kind: "card";
	index: number;
	name: string;
	deck: "anomaly" | "subspace";
}

export type CornerId = "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";

export interface CornerSpace {
	kind: "corner";
	index: number;
	name: string;
	corner: CornerId;
}

export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

export interface Player {
	index: number;
	position: number;
	credits: number;
	inBlackHole: boolean;
	/** Failed escape rolls since capture (auto-pay attempt starts at 3). */
	blackHoleTurns: number;
}

export type GamePhase = "awaiting-roll" | "awaiting-end-turn";

export type GameEvent =
	| { type: "roll"; playerIndex: number; dice: [number, number] }
	| { type: "step"; playerIndex: number; from: number; to: number }
	| { type: "earth-payout"; playerIndex: number; amount: number }
	| { type: "warp"; playerIndex: number; from: number; to: number }
	| { type: "black-hole-capture"; playerIndex: number }
	| {
			type: "black-hole-escape";
			playerIndex: number;
			method: "doubles" | "paid" | "auto-pay";
	  }
	| { type: "black-hole-failed"; playerIndex: number; turns: number };

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	phase: GamePhase;
	lastRoll: [number, number] | null;
	lastEvents: GameEvent[];
}
