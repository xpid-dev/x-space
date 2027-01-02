/**
 * Core domain types for Space Monopoly.
 * Pure TypeScript — zero Svelte/DOM imports (see docs/ENGINEERING.md §1).
 */

/** Ring length invariant: 28 spaces, corners at 0 / 7 / 14 / 21. */
export const BOARD_LENGTH = 28;

export type SpaceKind = "earth" | "property" | "galaxy" | "card" | "wormhole" | "blackhole";

/** Who drives a seat: a human at the device, or the autonomous AI pilot (M6). */
export type SeatController = "human" | "ai";

/**
 * The two deterministic AI strategy profiles (docs/7-milestone-ai-opponents.md):
 * conservative keeps a deep cash reserve and pair discipline; aggressive
 * expands fast, leans on takeovers, and liquidates hardest-first in debt.
 */
export type AiProfileId = "conservative" | "aggressive";

export type CardDeck = "anomaly" | "transmission";

/** The 8 planetary sector color groups (2 properties each). */
export type SectorGroup =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

export interface SpaceBase {
	readonly index: number;
	readonly name: string;
}

export interface EarthSpace extends SpaceBase {
	readonly kind: "earth";
}

export interface PropertySpace extends SpaceBase {
	readonly kind: "property";
	readonly group: SectorGroup;
	readonly price: number;
	/**
	 * Six absolute rent tiers: [base, system-bonus 2×, outpost 1, outpost 2,
	 * outpost 3, starbase]. Selection: starbase → t[5], outposts n → t[1+n],
	 * full color pair (no structures) → t[1], else base. The System Bonus
	 * doubles the base only and never stacks with structures (M2 default).
	 */
	readonly rentTiers: readonly number[];
}

export interface GalaxySpace extends SpaceBase {
	readonly kind: "galaxy";
	readonly price: number;
	/** Galaxy rent scales by Galaxies owned via GALAXY_RENT (board.ts), not tiers. */
}

export interface CardSpace extends SpaceBase {
	readonly kind: "card";
	readonly deck: CardDeck;
}

export interface WormholeSpace extends SpaceBase {
	readonly kind: "wormhole";
	/** Paired wormhole ring index this portal warps to (+14 clockwise). */
	readonly target: number;
}

export interface BlackHoleSpace extends SpaceBase {
	readonly kind: "blackhole";
}

export type Space =
	| EarthSpace
	| PropertySpace
	| GalaxySpace
	| CardSpace
	| WormholeSpace
	| BlackHoleSpace;

export type HullClass = "vanguard" | "cassini" | "helios" | "aegis";

/**
 * Card effects are pure data — one interpreter (`applyCardEffect` in
 * cards.ts) turns them into settled state deltas. Documented defaults:
 *  - moveTo/advanceTo never chain landing resolution (wormhole precedent);
 *    landing on the Black Hole via any card movement still captures.
 *  - advance grants the Earth Mission Grant on pass-or-land; retreat and
 *    moveTo (gravity pulls) never grant.
 *  - Unaffordable pay effects open liquidation with creditorId null (fees).
 */
export type CardEffect =
	| { readonly kind: "moveTo"; readonly tile: number }
	| { readonly kind: "advanceTo"; readonly tile: number }
	| { readonly kind: "advance"; readonly steps: number }
	| { readonly kind: "retreat"; readonly steps: number }
	| { readonly kind: "collect"; readonly amount: number }
	| { readonly kind: "pay"; readonly amount: number }
	| { readonly kind: "payPerOutpost"; readonly rate: number }
	| { readonly kind: "payPerProperty"; readonly rate: number }
	| { readonly kind: "keepThruster" };

export interface CardDef {
	readonly id: string;
	readonly deck: CardDeck;
	readonly title: string;
	/** Orbital Dispatch copy revealed on the card face. */
	readonly dispatch: string;
	readonly effect: CardEffect;
}

/** Shuffled draw pile + discard; keepable cards leave the pile entirely. */
export interface DeckState {
	readonly draw: readonly string[];
	readonly discard: readonly string[];
}

/** Optional Fast-Pace Modifiers chosen on the Setup screen (all default off). */
export interface GameModifiers {
	readonly quickStart: boolean;
	readonly turnLimit: boolean;
	readonly hostileTakeover: boolean;
}

/** Why the match ended — drives the Victory debrief copy. */
export type VictoryReason = "lastStanding" | "turnLimit";

export interface Player {
	readonly id: number;
	readonly name: string;
	readonly hull: HullClass;
	/** Livery color (CSS color string) used by the view layer. */
	readonly livery: string;
	pos: number;
	credits: number;
	inBlackHole: boolean;
	/** Trapped turns elapsed; 0 on capture. Auto fuel-pay fires on turn 3. */
	blackHoleTurns: number;
	/** Eliminated player: skipped in turn order, holdings released on bankruptcy. */
	bankrupt: boolean;
	/** Kept Escape Thrusters cards: free Black Hole escape (consumed on use). */
	escapeThrusters: number;
	/**
	 * Who drives this seat (M6). Saves predating AI pilots migrate to
	 * "human" — the lossless default that reproduces pre-M6 behaviour.
	 */
	controller: SeatController;
	/**
	 * AI strategy profile, non-null exactly when `controller === "ai"`
	 * (enforced by `createGame`, the persistence guards, and `isPlayer`).
	 */
	aiProfile: AiProfileId | null;
}

/** A player's claim on one property/galaxy tile (ring index key). */
export interface Holding {
	readonly ownerId: number;
	/** 0–3 lit Outpost beacons (properties only; galaxies never host structures). */
	readonly outposts: number;
	/** Starbase citadel: requires the full color pair + 3 outposts (M2 default). */
	readonly starbase: boolean;
	/** Mortgaged tiles collect no rent and host no structures. */
	readonly mortgaged: boolean;
}

export type Phase =
	| "rolling"
	| "awaitingBlackHoleChoice"
	| "awaitingLandingAction"
	| "awaitingCard"
	| "awaitingLiquidation"
	| "awaitingAuction"
	| "gameOver";

/**
 * A live Orbital Auction (M7): opened when a commander passes on (or cannot
 * afford) an unclaimed Planet/Galaxy. Pure serializable data — the cursor
 * seat is the only seat allowed to Bid or Drop, and every action either
 * shrinks `order` (a drop) or strictly raises `currentBid` (a bid), which
 * makes termination provable without any RNG.
 */
export interface AuctionState {
	/** Ring index of the auctioned, still-unclaimed tile. */
	readonly tile: number;
	/** Highest bid so far; 0 while no bid has been placed. */
	readonly currentBid: number;
	/** Seat holding the high bid; null while no bid has been placed. */
	readonly highBidderId: number | null;
	/**
	 * Clockwise bidder order starting at the landing seat (when solvent).
	 * Dropped seats are removed — the array only shrinks.
	 */
	readonly order: readonly number[];
	/** Index into `order` of the seat that must Bid or Drop now. */
	readonly cursor: number;
}

/** One side of a Direct Asset Trading offer (M7): credits + tiles + thrusters. */
export interface TradeSide {
	readonly credits: number;
	/** Ring indices of un-upgraded, unmortgaged sectors handed over. */
	readonly tiles: readonly number[];
	readonly thrusters: number;
}

/**
 * A trade proposal from `fromId` (the offerer) to `toId` (the recipient):
 * `give` is what the offerer hands over, `receive` what the recipient hands
 * over. Proposals live in the view layer (never persisted) — only executed
 * trades reach the GameState.
 */
export interface TradeOffer {
	readonly fromId: number;
	readonly toId: number;
	readonly give: TradeSide;
	readonly receive: TradeSide;
}

export interface DiceRoll {
	readonly d1: number;
	readonly d2: number;
}

export interface GameState {
	readonly players: readonly Player[];
	currentPlayerIndex: number;
	phase: Phase;
	lastRoll: DiceRoll | null;
	round: number;
	/** Mission Dispatch Log — append-only, capped by the engine. */
	readonly log: readonly string[];
	/** Tile ring index → claim. Absent key = unowned. */
	readonly ownership: Readonly<Record<number, Holding>>;
	/** CR still owed during liquidation (full debt, not shortfall); null when idle. */
	debt: number | null;
	/** Who is owed during liquidation; null for fees (fuel) with no creditor. */
	creditorId: number | null;
	/** Set when the match ends (phase "gameOver"). */
	winnerId: number | null;
	/** Why the match ended (null while it runs). */
	victoryReason: VictoryReason | null;
	/** Interstellar decks: shuffled draw piles + discards (M3). */
	readonly decks: Readonly<Record<CardDeck, DeckState>>;
	/** Optional pre-game modifiers (defaults: all off). */
	readonly modifiers: GameModifiers;
	/** Card id drawn and revealed but not yet committed (awaitingCard). */
	pendingCard: string | null;
	/**
	 * The live Orbital Auction (M7). Non-null exactly while the phase is
	 * "awaitingAuction" — an invariant the engine and the persistence guard
	 * both enforce.
	 */
	auction: AuctionState | null;
}

/** View-layer choreography cues emitted by the pure engine. */
export type TurnEvent =
	| { readonly type: "moved"; readonly from: number; readonly to: number }
	| { readonly type: "earthGrant"; readonly amount: number; readonly via: "pass" | "land" | "warp" }
	| { readonly type: "warp"; readonly from: number; readonly to: number }
	| { readonly type: "capture"; readonly at: number }
	| { readonly type: "escape"; readonly mode: "doubles" | "fuel" | "thruster" | "auto" }
	| { readonly type: "fuelPaid"; readonly amount: number }
	| { readonly type: "choiceRequired" }
	| { readonly type: "purchased"; readonly tile: number; readonly price: number }
	| {
			readonly type: "rentPaid";
			readonly amount: number;
			readonly from: number;
			readonly to: number;
			readonly tile: number;
	  }
	| { readonly type: "built"; readonly tile: number; readonly tier: "outpost" | "starbase" }
	| {
			readonly type: "structureSold";
			readonly tile: number;
			readonly tier: "outpost" | "starbase";
			readonly amount: number;
	  }
	| { readonly type: "cardDrawn"; readonly deck: CardDeck; readonly card: string }
	| {
			readonly type: "cardMove";
			readonly from: number;
			readonly to: number;
			/** steps = clockwise hops, back = counter-clockwise hops, streak = instant jump. */
			readonly mode: "steps" | "back" | "streak";
	  }
	| { readonly type: "creditsChanged"; readonly delta: number; readonly label: string }
	| {
			readonly type: "takeover";
			readonly tile: number;
			readonly amount: number;
			readonly from: number;
			readonly to: number;
	  }
	| { readonly type: "mortgaged"; readonly tile: number; readonly amount: number }
	| { readonly type: "debtSettled"; readonly amount: number; readonly creditorId: number | null }
	| { readonly type: "bankrupt"; readonly id: number; readonly creditorId: number | null }
	| { readonly type: "victory"; readonly id: number }
	| { readonly type: "auctionOpened"; readonly tile: number }
	| {
			readonly type: "bidPlaced";
			readonly tile: number;
			readonly amount: number;
			readonly bidderId: number;
	  }
	| {
			readonly type: "auctionWon";
			readonly tile: number;
			readonly amount: number;
			readonly bidderId: number;
	  }
	| { readonly type: "auctionAllPass"; readonly tile: number }
	| { readonly type: "tradeExecuted"; readonly fromId: number; readonly toId: number };

export interface TurnOutcome {
	readonly state: GameState;
	readonly events: readonly TurnEvent[];
}

/** Injectable dice roller (engine never touches Math.random). */
export type DiceRoller = () => DiceRoll;
