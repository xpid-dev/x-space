/**
 * Core domain types for Space Monopoly.
 * Pure TypeScript — zero Svelte/DOM imports (enforced by eslint + arch checks).
 */

/** Number of spaces in the clockwise ring. */
export const BOARD_SIZE = 28;

/** Color groups for the 16 planet/moon properties (8 pairs, 2 per group). */
export type PropertyColorGroup =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

/** Which deck a card space draws from. */
export type CardDeck = "anomaly" | "transmission";

/** Stable identifier of one card inside its deck (e.g. "anomaly-hyperjump"). */
export type CardId = string;

/**
 * What a drawn card does when applied. Move flavours are pinned (M3 RFC):
 * - "move" teleports (no Mission Grant even when it wraps past Earth);
 * - "advance" travels forward (wrapping past Earth pays the grant);
 * - "back" retreats (never pays). Every move flavour resolves its landing
 *   (wormholes warp once, the Black Hole traps) and then charges rent.
 */
export type CardEffect =
	| { readonly kind: "move"; readonly to: number }
	| { readonly kind: "advance"; readonly steps: number }
	| { readonly kind: "back"; readonly steps: number }
	| { readonly kind: "grant"; readonly amount: number }
	| { readonly kind: "pay"; readonly amount: number }
	| { readonly kind: "pay-per-outpost"; readonly per: number }
	| { readonly kind: "escape-thruster" };

/** One deck's pile state. `draw[0]` is the top card; reshuffle refills `draw` from `discard`. */
export interface DeckState {
	readonly draw: readonly CardId[];
	readonly discard: readonly CardId[];
}

/** Per-deck piles for both interstellar decks (JSON-safe for M4 persistence). */
export type DecksState = Readonly<Record<CardDeck, DeckState>>;

/** The mechanic implemented by each corner space. */
export type CornerMechanic = "earth" | "wormhole-alpha" | "wormhole-beta" | "black-hole";

export type SpaceKind = "corner" | "property" | "galaxy" | "card";

interface SpaceBase {
	readonly index: number;
	readonly name: string;
	readonly kind: SpaceKind;
}

/** A planet/moon property: base price plus five rent tiers (one per build state). */
export interface PropertySpace extends SpaceBase {
	readonly kind: "property";
	readonly colorGroup: PropertyColorGroup;
	readonly price: number;
	/** Rent tiers: [base, 1 outpost, 2 outposts, 3 outposts, starbase]. */
	readonly rentTiers: readonly [number, number, number, number, number];
}

/** A galaxy / warp gate: owned like a property; rent scales with count owned (see economy.ts). */
export interface GalaxySpace extends SpaceBase {
	readonly kind: "galaxy";
	readonly price: number;
}

/** A Cosmic Anomaly or Subspace Transmission card space (decks arrive in M3). */
export interface CardSpace extends SpaceBase {
	readonly kind: "card";
	readonly deck: CardDeck;
}

/** A corner space with a fixed board mechanic (GO, wormholes, Black Hole). */
export interface CornerSpace extends SpaceBase {
	readonly kind: "corner";
	readonly mechanic: CornerMechanic;
}

export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

/** Buildable structure on a planet/moon. Galaxies take no structures. */
export type Structure = "outpost" | "starbase";

/** Ownership record for one property/galaxy space. */
export interface Ownership {
	readonly ownerId: string;
	/** Outposts built: 0–3. The Starbase is a fourth structure gated on the color pair. */
	readonly outposts: 0 | 1 | 2 | 3;
	readonly starbase: boolean;
	/** Mortgaged spaces collect no rent, don't count toward bonuses, and can't be built on. */
	readonly mortgaged: boolean;
}

/** Rent the active player could not afford — resolved by liquidation or bankruptcy. */
export interface PendingDebt {
	readonly playerId: string;
	/** null = bank debt: no creditor to inherit the estate; properties release as unowned. */
	readonly creditorId: string | null;
	readonly amount: number;
}

/**
 * A live Orbital Auction (M7 requirement reversal): passing on (or being
 * unable to afford) an unclaimed Planet/Galaxy hands it to every solvent
 * player. Bids rotate through `order` (seat order starting AFTER the passer);
 * the cursor seat must Bid or Drop. `currentBid` is 0 until the first bid —
 * the minimum legal bid is the opening bid (see engine/auction.ts).
 */
export interface AuctionState {
	readonly spaceIndex: number;
	/** Standing bid amount (0 = nobody has bid yet). */
	readonly currentBid: number;
	/** The seat holding the standing bid, or null while no bid stands. */
	readonly highBidderId: string | null;
	/** Bidding rotation: solvent seat ids, starting after the passer. */
	readonly order: readonly string[];
	/** Index into `order` of the seat that must act. */
	readonly cursor: number;
	/** Seats that dropped out (auto-dropped at open when they cannot meet the opening bid). */
	readonly dropped: readonly string[];
}

/**
 * A Direct Asset Trading proposal (M7): credits + un-upgraded Planets/Galaxies
 * + Escape Thrusters, in either direction. Envelope-level view state — it is
 * NOT part of GameState; only its execution is an engine transition.
 */
export interface TradeOffer {
	readonly fromId: string;
	readonly toId: string;
	/** Credits fromId offers to toId. */
	readonly creditsFrom: number;
	/** Credits toId offers to fromId. */
	readonly creditsTo: number;
	/** Space indices fromId transfers to toId (un-upgraded only; mortgaged allowed). */
	readonly spacesFrom: readonly number[];
	/** Space indices toId transfers to fromId. */
	readonly spacesTo: readonly number[];
	readonly thrustersFrom: number;
	readonly thrustersTo: number;
}

/** What the landing prompts offer after a roll (derived by engine, rendered by the UI). */
export type LandingDecision =
	| { readonly kind: "buy"; readonly spaceIndex: number }
	| { readonly kind: "upgrade"; readonly spaceIndex: number }
	/** Hostile Takeover: buy an opponent's un-upgraded planet for `price` (2× base), replacing rent. */
	| {
			readonly kind: "takeover";
			readonly spaceIndex: number;
			readonly ownerId: string;
			readonly price: number;
	  };

/** Who drives a seat: a person at the device, or the autonomous AI Pilot. */
export type PlayerController = "human" | "ai";

/** AI strategy profiles (docs/7-milestone-ai-opponents.md §2): distinct risk appetites. */
export type AiProfileId = "conservative" | "aggressive";

/** A player's pre-game configuration: handle, ship picks, and seat controller. */
export interface PlayerConfig {
	readonly name: string;
	/** Index into the view-layer ship palette (engine stays presentation-free). */
	readonly colorIndex: number;
	/** Index into the view-layer ship icon set. */
	readonly iconIndex: number;
	/** Human hotseat or AI Pilot; defaults to "human" wherever omitted. */
	readonly controller: PlayerController;
	/** AI strategy profile (only meaningful when controller is "ai"). */
	readonly aiProfile: AiProfileId;
}

/** Optional Fast-Pace Modifiers toggled on the Setup screen (all default OFF). */
export interface SpeedModifiers {
	/** Deal 2 random unowned properties to each player at game start. */
	readonly quickStart: boolean;
	/** End the match after 20 rounds; highest net worth (credits + property value) wins. */
	readonly turnLimit: boolean;
	/** Landing on an opponent's un-upgraded planet allows buying it for 2× base price. */
	readonly hostileTakeover: boolean;
}

export const DEFAULT_MODIFIERS: SpeedModifiers = {
	quickStart: false,
	turnLimit: false,
	hostileTakeover: false,
};

/** Everything createGame needs to start a match. */
export interface GameConfig {
	readonly players: readonly PlayerConfig[];
	readonly modifiers: SpeedModifiers;
}

/** A single turn's dice roll as two six-sided values. */
export type DiceRoll = readonly [number, number];

export interface PlayerState {
	readonly id: string;
	readonly name: string;
	/** Index into the view-layer ship palette (engine stays presentation-free). */
	readonly colorIndex: number;
	/** Index into the view-layer ship icon set. */
	readonly iconIndex: number;
	readonly pos: number;
	readonly credits: number;
	readonly inBlackHole: boolean;
	/** Non-doubles trapped rolls taken so far; auto-release on the 3rd. */
	readonly blackHoleTurns: number;
	/** Eliminated: skipped in turn order, estate already dispositioned. */
	readonly bankrupt: boolean;
	/** Keepable cards held (Escape Thrusters): drawn, never discarded until spent. */
	readonly heldCards: readonly CardId[];
	/** Who drives this seat (M6): human hotseat player or AI Pilot. */
	readonly controller: PlayerController;
	/** AI strategy profile carried from the seat config (M6). */
	readonly aiProfile: AiProfileId;
}

export interface GameState {
	readonly players: readonly PlayerState[];
	readonly currentPlayerIndex: number;
	/** The most recent dice roll, or null before the first roll. */
	readonly dice: DiceRoll | null;
	/** Incremented by every endTurn — useful for HUD/debug. */
	readonly turnCount: number;
	/** Space index → ownership. Numeric keys; JSON serializes them as strings (M4 persists this). */
	readonly ownership: Readonly<Record<number, Ownership>>;
	/** Unpaid rent awaiting liquidation; blocks roll/build/endTurn until resolved. */
	readonly pendingDebt: PendingDebt | null;
	/** A live Orbital Auction (M7); gates roll/endTurn/trading until resolved. */
	readonly auction: AuctionState | null;
	/** Set once exactly one non-bankrupt player remains, or the turn limit expires. */
	readonly winnerId: string | null;
	/** How the match ended — drives the Victory presentation copy. */
	readonly endReason: "elimination" | "turn-limit" | null;
	/** Optional Fast-Pace Modifiers active in this match. */
	readonly modifiers: SpeedModifiers;
	/** Interstellar card deck piles (shuffled at createGame; JSON-safe). */
	readonly decks: DecksState;
	/** Completed rounds of the surviving-player cycle (starts at 1; Turn Limit reads this). */
	readonly round: number;
}

/** Observable outcomes of an engine transition — exactly what the HUD renders. */
export type MoveEvent =
	| { readonly type: "rolled"; readonly playerId: string; readonly dice: DiceRoll }
	| {
			readonly type: "moved";
			readonly playerId: string;
			readonly from: number;
			readonly to: number;
	  }
	| { readonly type: "earth-grant"; readonly playerId: string; readonly amount: number }
	| {
			readonly type: "warped";
			readonly playerId: string;
			readonly from: number;
			readonly to: number;
	  }
	| { readonly type: "trapped"; readonly playerId: string }
	| {
			readonly type: "escaped";
			readonly playerId: string;
			readonly via: "doubles" | "fuel" | "auto" | "thrusters";
	  }
	| { readonly type: "fuel-paid"; readonly playerId: string; readonly amount: number }
	| {
			readonly type: "card-drawn";
			readonly playerId: string;
			readonly deck: CardDeck;
			readonly cardId: CardId;
	  }
	| {
			readonly type: "card-effect";
			readonly playerId: string;
			readonly cardId: CardId;
			readonly effect: CardEffect;
	  }
	| {
			readonly type: "takeover";
			readonly playerId: string;
			readonly spaceIndex: number;
			readonly ownerId: string;
			readonly price: number;
	  }
	| {
			readonly type: "purchased";
			readonly playerId: string;
			readonly spaceIndex: number;
			readonly price: number;
	  }
	| { readonly type: "passed"; readonly playerId: string; readonly spaceIndex: number }
	| {
			readonly type: "auction-opened";
			readonly spaceIndex: number;
			readonly openingBid: number;
	  }
	| { readonly type: "auction-bid"; readonly playerId: string; readonly amount: number }
	| { readonly type: "auction-dropped"; readonly playerId: string }
	| {
			readonly type: "auction-won";
			readonly playerId: string;
			readonly spaceIndex: number;
			readonly amount: number;
	  }
	| { readonly type: "auction-failed"; readonly spaceIndex: number }
	| {
			readonly type: "trade-executed";
			readonly fromId: string;
			readonly toId: string;
			readonly creditsFrom: number;
			readonly creditsTo: number;
			readonly spacesFrom: readonly number[];
			readonly spacesTo: readonly number[];
			readonly thrustersFrom: number;
			readonly thrustersTo: number;
	  }
	| {
			readonly type: "rent-charged";
			readonly payerId: string;
			readonly ownerId: string;
			readonly amount: number;
	  }
	| {
			readonly type: "debt-created";
			readonly playerId: string;
			readonly creditorId: string | null;
			readonly amount: number;
			/** What created the debt: rent (default) or a card payment. */
			readonly cause?: "rent" | "card";
	  }
	| {
			readonly type: "debt-settled";
			readonly playerId: string;
			readonly creditorId: string | null;
			readonly amount: number;
	  }
	| {
			readonly type: "upgraded";
			readonly playerId: string;
			readonly spaceIndex: number;
			readonly structure: Structure;
			readonly cost: number;
	  }
	| {
			readonly type: "sold";
			readonly playerId: string;
			readonly spaceIndex: number;
			readonly structure: Structure;
			readonly refund: number;
	  }
	| {
			readonly type: "mortgaged";
			readonly playerId: string;
			readonly spaceIndex: number;
			readonly value: number;
	  }
	| {
			readonly type: "redeemed";
			readonly playerId: string;
			readonly spaceIndex: number;
			readonly cost: number;
	  }
	| {
			readonly type: "bankrupt";
			readonly playerId: string;
			readonly creditorId: string | null;
			readonly transferred: number;
	  }
	| { readonly type: "game-over"; readonly winnerId: string };

/** Result of a pure state transition: the next state plus its observable events. */
export interface TransitionResult {
	readonly state: GameState;
	readonly events: readonly MoveEvent[];
}
