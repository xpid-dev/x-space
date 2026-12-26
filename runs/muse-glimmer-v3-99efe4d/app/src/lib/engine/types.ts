/** Core domain types for Space Monopoly. Pure data — no Svelte/DOM imports. */

export type CornerId = "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";

export interface CornerSpace {
	kind: "corner";
	index: number;
	name: string;
	corner: CornerId;
	/** Short mission copy shown under the name (view-layer flavour, engine-neutral). */
	tagline: string;
}

export interface PropertySpace {
	kind: "property";
	index: number;
	name: string;
	groupId: string;
	groupName: string;
	price: number;
	/**
	 * Rent by development tier, length 5:
	 * [base, 1 outpost, 2 outposts, 3 outposts, starbase].
	 * Consumed by Milestone 2 upgrades; defined now so curves are not reworked later.
	 */
	rentTiers: readonly number[];
	color: string;
}

export interface GalaxySpace {
	kind: "galaxy";
	index: number;
	name: string;
	price: number;
	/**
	 * Rent by number of unmortgaged Galaxies owned by the player, length 5:
	 * [0 owned (never charged), 1, 2, 3, 4]. Consumed in Milestone 2.
	 */
	rentByCount: readonly number[];
}

export interface CardSpace {
	kind: "card";
	index: number;
	name: string;
	deck: "anomaly" | "transmission";
}

export type Space = CornerSpace | PropertySpace | GalaxySpace | CardSpace;

export interface Player {
	id: number;
	name: string;
	color: string;
	icon: import("./setup").ShipIcon;
	/** Who drives this seat: a human at the device or an autonomous AI Pilot. */
	controller: import("./setup").ControllerType;
	/** AI strategy profile; always null for human seats. */
	aiProfile: import("./setup").AiProfileId | null;
	position: number;
	credits: number;
	inBlackHole: boolean;
	blackHoleTurns: number;
	bankrupt: boolean;
	/** Keepable card ids held by this player (e.g. Escape Thrusters). */
	heldCards: string[];
}

export type PropertyTier = 0 | 1 | 2 | 3 | 4;

/** Ownership record for one property/galaxy space, keyed by space index. */
export interface PropertyState {
	ownerId: number;
	/** 0 = base, 1–3 = Outposts, 4 = Starbase. Galaxies always stay 0. */
	tier: PropertyTier;
	mortgaged: boolean;
}

/**
 * What the view should offer the active player after a roll settles.
 * The engine transfers nothing for rent here — the view drives the
 * pay/liquidate/bankrupt loop through the economy actions.
 */
export type LandingInfo =
	| { kind: "none" }
	| { kind: "buy"; spaceIndex: number; price: number }
	| { kind: "upgrade"; spaceIndex: number; nextTier: PropertyTier; cost: number }
	| { kind: "upgrade-locked"; spaceIndex: number; cost: number }
	| { kind: "rent"; spaceIndex: number; ownerId: number; amount: number }
	| { kind: "card"; spaceIndex: number; deck: "anomaly" | "transmission" }
	| { kind: "takeover"; spaceIndex: number; ownerId: number; price: number };

export interface ActionResult {
	state: GameState;
	ok: boolean;
	reason?: string;
}

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	/** Last roll, cleared by endTurn. */
	dice: readonly [number, number] | null;
	/** Ownership by space index; absent = unowned. */
	properties: Record<number, PropertyState>;
	/** Card decks (draw pile top = end of array). */
	decks: Record<import("./cards").DeckId, import("./cards").DeckState>;
	/** Fast-Pace Modifiers chosen at setup; all default off. */
	modifiers: import("./setup").GameModifiers;
	/** 1-based round counter; increments when the turn wraps past player 0. */
	round: number;
}

export interface RollResult {
	playerId: number;
	dice: readonly [number, number];
	from: number;
	/** Ring indices stepped through by the dice move only (excludes any warp leap). */
	path: number[];
	passedEarth: boolean;
	earthPayout: number;
	/** Present when a wormhole warp fired. */
	warpedFrom?: number;
	warpedTo?: number;
	/** Player landed on the Black Hole this roll (or was already trapped and stayed). */
	trapped: boolean;
	/** Player was trapped before the roll and is now free (doubles or auto-pay). */
	escaped: boolean;
	/** Turn-3 auto-pay deducted fuel credits to free a trapped player who did not move. */
	autoPaid?: boolean;
	finalPosition: number;
	/** Post-move offer (buy/upgrade/rent/none) for the settled position. */
	landing: LandingInfo;
}

export type DiceRoller = () => [number, number];

export const BOARD_SIZE = 28;
export const EARTH_PAYOUT = 200;
export const WORMHOLE_OFFSET = 14;
export const STARTING_CREDITS = 1500;
export const FUEL_ESCAPE_COST = 50;
export const BLACK_HOLE_AUTO_PAY_TURN = 3;
/** Outpost (tiers 1–3) build cost: half the space price, each. */
export const OUTPOST_COST_FRACTION = 0.5;
/** Starbase (tier 4) build cost: full space price. */
export const STARBASE_COST_FRACTION = 1;
/** Selling a development returns half of its build cost. */
export const SELL_BACK_FRACTION = 0.5;
/** Mortgage payout and redemption cost: half the space price (no interest). */
export const MORTGAGE_FRACTION = 0.5;
