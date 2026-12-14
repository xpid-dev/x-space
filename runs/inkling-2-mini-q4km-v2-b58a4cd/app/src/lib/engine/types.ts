/**
 * Space Monopoly — engine core types.
 *
 * Pure TypeScript data model. No Svelte, DOM, or browser imports allowed in
 * this file — the engine stays headless and deterministic.
 */

import type { DeckName, DeckState } from "./cards";

/** Number of players in a match (hotseat). */
export type PlayerCount = 2 | 3 | 4;

/** Number of spaces on the board. Must equal the board data length. */
export const BOARD_SIZE = 28;

/** Default ship colors (positional palette). */
export const DEFAULT_PLAYER_COLORS = ["#38bdf8", "#fbbf24", "#f472b6", "#a3e635"] as const;

/** Default ship icon id used when the player leaves the picker untouched. */
export const DEFAULT_SHIP_ICON = "rocket";

/** Keepable card ids a ship hold can carry. Escape Thrusters exit the Black Hole for free. */
export const ESCAPE_THRUSTERS_ID = "escape-thrusters";

/** Deterministic random source: returns a float in [0, 1). */
export type Rng = () => number;

/** Which side of the board a space lives on (drives tile chrome). */
export type Side = 0 | 1 | 2 | 3;

export type SpaceKind = "go" | "property" | "galaxy" | "card" | "wormhole" | "blackhole";

export interface BaseSpace {
	/** Position on the 28-space loop (0 = Earth). */
	id: number;
	/** 8x8 grid row (0 = top, 7 = bottom). */
	row: number;
	/** 8x8 grid col (0 = left, 7 = right). */
	col: number;
	/** Full display name. */
	name: string;
	/** Short label used on board tiles. */
	shortName: string;
	kind: SpaceKind;
	/** Board side: 0 bottom row, 1 left column, 2 top row, 3 right column. */
	side: Side;
	/** Accent color (hex) used for the tile accent bar and its identity. */
	accent: string;
}

export interface GoSpace extends BaseSpace {
	kind: "go";
	/** Credits granted when passing or landing on Earth. */
	grant: number;
}

export interface PropertySpace extends BaseSpace {
	kind: "property";
	/** Color-pair group (e.g. "Inner Rock"). */
	group: string;
	/** Starting price of the property. */
	price: number;
	/** Rent tiers: [no outposts, outpost 1, outpost 3, starbase]. */
	rent: [number, number, number, number];
}

export interface GalaxySpace extends BaseSpace {
	kind: "galaxy";
	/** Rent indexed by the number of Galaxies owned (1..4). */
	rentByOwnership: [number, number, number, number];
}

export interface CardSpace extends BaseSpace {
	kind: "card";
	deck: "cosmic-anomaly" | "subspace-transmission";
	flavor: string;
}

export interface WormholeSpace extends BaseSpace {
	kind: "wormhole";
	/** Space this wormhole warps to. */
	warpTarget: number;
}

export interface BlackHoleSpace extends BaseSpace {
	kind: "blackhole";
	/** Credits required to pay fuel and escape. */
	fuelCost: number;
}

export type Space =
	| GoSpace
	| PropertySpace
	| GalaxySpace
	| CardSpace
	| WormholeSpace
	| BlackHoleSpace;

// ---------------------------------------------------------------------------
// Game state
// ---------------------------------------------------------------------------

export interface PlayerState {
	id: number;
	/** Display name (custom from Setup; defaults to "Player N"). */
	name: string;
	/** Ship accent color hex (custom from Setup; defaults to the positional palette). */
	color: string;
	/** Ship icon id (Setup maps ids to Lucide icon components). */
	icon: string;
	/** Position on the board loop (0 = Earth). */
	position: number;
	credits: number;
	/** True while trapped inside the Event Horizon. */
	inBlackHole: boolean;
	/** Count of consecutive black-hole turns spent trapped (0 = freshly entered). */
	blackHoleTurns: number;
	/** True once the ship has declared bankruptcy — skipped in turn order. */
	bankrupt: boolean;
	/** Kept card ids carried in the ship's hold (e.g. Escape Thrusters). */
	keepCards: string[];
}

/** A pending fuel-payment decision on a trapped turn (non-doubles roll). */
export interface AwaitingEscape {
	playerId: number;
	fuelCost: number;
	/** Whether the player can afford the fuel right now. */
	canAfford: boolean;
	/** Whether the player holds a kept Escape Thrusters card. */
	canPlayThrusters: boolean;
	/** Dice total the ship will move by once the player chooses to pay. */
	moveTotal: number;
}

/** Per-purchasable-space ownership record. Keyed by space id. */
export interface PropertyState {
	/** Player id that owns the space, or null when unowned. */
	ownerId: number | null;
	/** Rentable upgrades built on a property (0..3). Mutually exclusive with starbase. */
	outposts: number;
	/** The tier-4 pinnacle upgrade — requires 3 outposts and a full color pair. */
	starbase: boolean;
}

/** A pending buy/pass decision after landing on an unowned Planet/Moon/Galaxy. */
export interface PendingPurchase {
	spaceId: number;
	price: number;
}

/** A pending upgrade decision after landing on an owned Planet/Moon. */
export interface PendingUpgrade {
	spaceId: number;
}

/** A pending card draw — the ship landed on a card space and a card was applied. */
export interface PendingCard {
	/** The card's catalog id. */
	cardId: string;
	/** The deck the card came from. */
	deck: DeckName;
	/** Player whose ship drew the card. */
	playerId: number;
	/** Whether the card is kept in the ship's hold (Escape Thrusters). */
	kept: boolean;
}

/** A pending hostile-takeover decision after landing on an un-upgraded enemy planet. */
export interface PendingTakeover {
	spaceId: number;
	/** Player currently holding the space. */
	ownerId: number;
	/** 2× base price required to take over. */
	price: number;
}

/** A pending liquidation decision — the rent is owed but unaffordable. */
export interface PendingLiquidation {
	spaceId: number;
	/** Player owed the rent. */
	creditorId: number;
	/** Rent the active player owes. */
	rentOwed: number;
}

/** The optional Fast-Pace Modifiers carried on the engine state. */
export interface ActiveOptions {
	/** Deal 2 random unowned properties to each player at game start. */
	quickStart: boolean;
	/** End the match after 20 rounds; highest net worth wins. */
	turnLimit: boolean;
	/** Landing on an un-upgraded enemy planet offers a 2× takeover prompt. */
	hostileTakeover: boolean;
}

/** Options captured at game creation (names/colors/icons + modifiers + rng seam). */
export interface GameOptions {
	names?: string[];
	colors?: string[];
	icons?: string[];
	quickStart?: boolean;
	turnLimit?: boolean;
	hostileTakeover?: boolean;
	/** Deterministic random source (defaults to Math.random). */
	rng?: Rng;
}

/** A match-ending win marker — set once and never cleared. */
export interface Victory {
	winnerId: number;
	/** How the match ended. */
	reason: "last-standing" | "turn-limit";
}

export interface LogEntry {
	id: number;
	message: string;
	kind:
		| "roll"
		| "move"
		| "grant"
		| "warp"
		| "trap"
		| "escape"
		| "awaiting-fuel"
		| "turn"
		| "buy"
		| "pass"
		| "rent"
		| "upgrade"
		| "sell"
		| "mortgage"
		| "bankrupt"
		| "victory"
		| "card"
		| "takeover";
	playerId: number | null;
}

export interface GameState {
	playerCount: PlayerCount;
	players: PlayerState[];
	currentPlayerIndex: number;
	turnNumber: number;
	/** Round counter (1-based). Increments when the active player wraps to the first active ship. */
	roundNumber: number;
	lastRoll: { die1: number; die2: number } | null;
	/** Non-null when the active player is trapped and must choose fuel escape. */
	awaitingEscape: AwaitingEscape | null;
	/** Ownership + upgrade records keyed by space id (properties and galaxies). */
	properties: Record<number, PropertyState>;
	/** Non-null while the active player must decide on an unowned space. */
	pendingPurchase: PendingPurchase | null;
	/** Non-null while the active player must decide whether to build an upgrade. */
	pendingUpgrade: PendingUpgrade | null;
	/** Non-null while the active player owes rent they cannot yet cover. */
	pendingLiquidation: PendingLiquidation | null;
	/** Non-null while the active player must acknowledge a drawn card. */
	pendingCard: PendingCard | null;
	/** Non-null while the active player must decide on an un-upgraded enemy planet (Hostile Takeover). */
	pendingTakeover: PendingTakeover | null;
	/** Non-null once a winner emerges — the match is over. */
	victory: Victory | null;
	/** True once the active player has rolled and moved this turn — resets at endTurn. */
	rolledThisTurn: boolean;
	/** The Fast-Pace Modifiers active for this match. */
	options: ActiveOptions;
	/** Both card decks, shuffled and cycling (drawn cards go to the discard pile). */
	decks: Record<DeckName, DeckState>;
	log: LogEntry[];
}

// ---------------------------------------------------------------------------
// Roll result — the engine's single output, carrying everything the view
// needs to animate toward the already-settled state.
// ---------------------------------------------------------------------------

export type GameEvent =
	| { type: "roll"; playerId: number; die1: number; die2: number }
	| { type: "move"; playerId: number; path: number[] }
	| { type: "earth-grant"; playerId: number; amount: number }
	| { type: "warp"; playerId: number; path: number[]; via: 7 | 21 }
	| { type: "trapped"; playerId: number }
	| {
			type: "escape";
			playerId: number;
			via: "doubles" | "fuel" | "thrusters";
			fuelCost?: number;
			thrusters?: boolean;
	  }
	| { type: "awaiting-fuel"; playerId: number; fuelCost: number }
	| { type: "staying-trapped"; playerId: number }
	| { type: "purchase"; playerId: number; spaceId: number; price: number }
	| { type: "pass-purchase"; playerId: number; spaceId: number }
	| { type: "rent"; payerId: number; ownerId: number; spaceId: number; amount: number }
	| {
			type: "upgrade";
			playerId: number;
			spaceId: number;
			kind: "outpost" | "starbase";
			cost: number;
	  }
	| {
			type: "sell-upgrade";
			playerId: number;
			spaceId: number;
			kind: "outpost" | "starbase";
			proceeds: number;
	  }
	| { type: "mortgage"; playerId: number; spaceId: number; proceeds: number }
	| { type: "card"; playerId: number; cardId: string; deck: DeckName; kept: boolean }
	| { type: "takeover"; playerId: number; spaceId: number; ownerId: number; price: number }
	| { type: "bankrupt"; playerId: number; creditorId: number | null; releasedSpaceIds: number[] }
	| { type: "victory"; winnerId: number };

export interface RollResult {
	/** Settled, post-transition state. The view animates toward it. */
	state: GameState;
	/** Ordered events describing what happened in this roll. */
	events: GameEvent[];
	/**
	 * Waypoints the active player's ship visited this roll, excluding the
	 * origin — including wormhole warp steps. Empty when the ship did not move
	 * (e.g. staying trapped in the Black Hole).
	 */
	path: number[];
}

export interface SettledMovementResult {
	state: GameState;
	events: GameEvent[];
	path: number[];
}
