/**
 * Core domain types for Space Monopoly.
 * Pure TypeScript — no Svelte or DOM imports. See docs/1-overview.md §2.
 */

export type SpaceKind = "corner" | "property" | "galaxy" | "card";

export interface BaseSpace {
	index: number;
	name: string;
	kind: SpaceKind;
}

export type CornerKind = "earth" | "wormhole-alpha" | "wormhole-beta" | "black-hole";

export interface CornerSpace extends BaseSpace {
	kind: "corner";
	cornerKind: CornerKind;
}

/**
 * Rent ladder for purchasable spaces (Milestone 2 economics; defined now so
 * the board data is complete). Index 0 = undeveloped base rent,
 * 1 = full-pair / system bonus, 2–3 = Outposts 1–2, 4 = Outposts 3 / Starbase.
 */
export type RentTiers = readonly [number, number, number, number, number];

export interface PropertySpace extends BaseSpace {
	kind: "property";
	groupId: string;
	groupName: string;
	price: number;
	/** Undeveloped base rent (rentTiers[0]). */
	baseRent: number;
	rentTiers: RentTiers;
}

export interface GalaxySpace extends BaseSpace {
	kind: "galaxy";
	price: number;
	/** Rent while it is the only Galaxy held (rentTiers[0]). */
	baseRent: number;
	/** Tiers by Galaxy count held: 1, 2, 3, 4 Galaxies. */
	rentTiers: RentTiers;
}

export type CardKind = "anomaly" | "subspace";

export interface CardSpace extends BaseSpace {
	kind: "card";
	cardKind: CardKind;
}

export type Space = CornerSpace | PropertySpace | GalaxySpace | CardSpace;

export interface Player {
	id: number;
	name: string;
	hullIndex: 0 | 1 | 2 | 3;
	livery: string;
	credits: number;
	position: number;
	inBlackHole: boolean;
	blackHoleTurns: number;
}

export type RollEvent =
	| { type: "move"; from: number; to: number; dice: [number, number] }
	| { type: "earth-grant"; amount: number; wraps: number }
	| { type: "wormhole"; from: number; to: number; grant: number }
	| { type: "black-hole-trap"; position: number }
	| { type: "black-hole-escape"; dice: [number, number] }
	| { type: "black-hole-stay"; attempts: number }
	| { type: "black-hole-auto-pay"; amount: number }
	| { type: "black-hole-payment"; amount: number };

export interface LastRoll {
	dice: [number, number];
	/** Dice-step indices only (start exclusive). Warp is a separate event. */
	path: number[];
	events: RollEvent[];
	/** True when this record came from a paid Black Hole escape, not a roll. */
	viaPayment?: boolean;
}

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	hasRolled: boolean;
	lastRoll: LastRoll | null;
}

export type PlayerCount = 2 | 3 | 4;
