/**
 * Core domain types for Space Monopoly.
 *
 * Pure TypeScript — no Svelte, no DOM, no globals. The engine models ring
 * positions only; rendered grid geometry is a view-layer concern.
 */

/** Palette key for the 8 symmetrical property pairs (see board.ts). */
export type ColorGroupId =
	| "innerRock"
	| "redFrontier"
	| "asteroidBelt"
	| "jovian"
	| "ringed"
	| "iceGiants"
	| "kuiperEdge"
	| "homeOrbit";

/** Flavor of the two card decks. */
export type CardDeck = "cosmicAnomaly" | "subspaceTransmission";

/** Unique card id within the combined 28-card registry (cards.ts). */
export type CardId = string;

/** A keepable card a player may hold (Escape Thrusters exits the Black Hole free). */
export type HeldCardId = "escapeThrusters";

/**
 * The functional effect of a card. Pure data — cards.ts applies it to a
 * GameState; the view only renders it. `credits.amount` is negative for a
 * payment. `moveTo` never pays the Earth grant and never chain-warps or
 * chain-draws (documented no-chain rule).
 */
export type CardEffect =
	| { readonly kind: "credits"; readonly amount: number }
	| { readonly kind: "payPerUpgrade"; readonly amount: number }
	| { readonly kind: "moveTo"; readonly index: number; readonly trap?: boolean }
	| { readonly kind: "gainKeepable"; readonly held: HeldCardId };

/** One card definition. `icon` is a view-layer key (lucide icon name). */
export interface CardDef {
	readonly id: CardId;
	readonly deck: CardDeck;
	readonly title: string;
	/** Short effect summary shown on the draw dialog and in Help. */
	readonly summary: string;
	readonly icon: string;
	readonly effect: CardEffect;
}

/** A deck's two piles. Draw pops from `drawPile`; exhaustion reshuffles `discardPile`. */
export interface DeckState {
	readonly drawPile: readonly CardId[];
	readonly discardPile: readonly CardId[];
}

/** The card just drawn (kept on GameState so the view can present it once). */
export interface DrawnCard {
	readonly deck: CardDeck;
	readonly cardId: CardId;
	readonly playerId: number;
}

/**
 * Settled facts about the most recent roll, recorded by rollDiceAndMove.
 * The store animates from these and never re-derives them from dice math —
 * card effects can move, trap, or pay credits beyond the dice walk.
 */
export interface RollOutcome {
	readonly dice: DiceRoll;
	/** Ring index the ship started the roll on. */
	readonly from: number;
	/** Dice steps taken: ring indices from→landed, excluding `from`. */
	readonly path: readonly number[];
	/** Dice destination before any warp or card effect. */
	readonly landed: number;
	/** Wormhole target when the landing warped, else null. */
	readonly warpedTo: number | null;
	/** Credits gained from Earth grants during the dice walk (cards excluded). */
	readonly grant: number;
	/** True when the ship ended the roll trapped in the Black Hole. */
	readonly trapped: boolean;
	/** The card drawn this roll, or null. */
	readonly drawn: DrawnCard | null;
	/** Position before the card effect (null when no card was drawn). */
	readonly cardFrom: number | null;
	/** Position after the card effect (null when the card did not move the ship). */
	readonly cardTo: number | null;
	/** True when the card trapped the ship (Gravity Surge). */
	readonly cardTrap: boolean;
	/** Credits gained from the card effect (positive; payments excluded). */
	readonly cardGrant: number;
}

/**
 * Functional kind of a space. Note: corner identity (indices 0/7/14/21) is
 * derived from ring position via `isCorner` in board.ts — it is NOT encoded
 * here, because Wormhole Alpha/Beta and the Black Hole are corners too but
 * carry their own functional kinds. Only Earth uses kind "earth".
 */
export type SpaceKind = "earth" | "property" | "galaxy" | "card" | "wormhole" | "blackhole";

interface SpaceBase {
	/** Canonical ring position, 0–27. Invariant of the game rules. */
	readonly index: number;
	readonly name: string;
}

/** Earth (GO) — the bottom-right corner and payroll hub. */
export interface CornerSpace extends SpaceBase {
	readonly kind: "earth";
}

/** A planet/moon property: color group, base price, and 4 rent tiers. */
export interface PropertySpace extends SpaceBase {
	readonly kind: "property";
	readonly colorGroup: ColorGroupId;
	readonly price: number;
	/** Rent tiers [base, 1-outpost, 2-outposts, 3-outposts/Starbase], ascending. */
	readonly rentTiers: readonly number[];
}

/** Galaxy / Warp Gate — rent scales with galaxies controlled (Milestone 2). */
export interface GalaxySpace extends SpaceBase {
	readonly kind: "galaxy";
}

/** Card space — draws from the named deck (Milestone 3). */
export interface CardSpace extends SpaceBase {
	readonly kind: "card";
	readonly deck: CardDeck;
}

/** Wormhole — warps the ship 14 spaces forward on landing. */
export interface WormholeSpace extends SpaceBase {
	readonly kind: "wormhole";
}

/** Black Hole — traps the ship in the Event Horizon on landing. */
export interface BlackHoleSpace extends SpaceBase {
	readonly kind: "blackhole";
}

export type Space =
	| CornerSpace
	| PropertySpace
	| GalaxySpace
	| CardSpace
	| WormholeSpace
	| BlackHoleSpace;

/** One turn-activity-log entry. The engine appends; the HUD renders. */
export interface LogEntry {
	/** Monotonic id: the entry's position in the log when appended. */
	readonly id: number;
	/** Human-readable 1-based turn number in progress when the entry was appended. */
	readonly turn: number;
	/** The player the entry is about, or null for system/bank events. */
	readonly playerId: number | null;
	readonly text: string;
}

/**
 * An unresolved debt. While set, the debtor must liquidate (sell upgrades /
 * mortgage properties — proceeds pay the debt down first) or declare
 * bankruptcy. The engine never blocks; the view renders the debt as a dialog.
 */
export interface LiquidationDemand {
	/** Credits still owed. Sell/mortgage proceeds reduce it; excess lands in credits. */
	readonly owed: number;
	/** Creditor player id, or null when the debt is owed to the bank (fuel). */
	readonly creditorId: number | null;
	/** Why the debt exists. Fuel debt releases the trapped ship once settled. */
	readonly source: "rent" | "fuel" | "card";
}

/** Optional Fast-Pace Modifiers (Setup screen toggles; all default OFF). */
export interface SpeedModifiers {
	/** Deal 2 random unowned planets to each pilot at game start. */
	readonly quickStart: boolean;
	/** End the match after 20 rounds; highest net worth wins. */
	readonly turnLimit: boolean;
	/** Landing on an opponent's un-upgraded planet allows a 2× price buyout. */
	readonly hostileTakeover: boolean;
}

/**
 * Who flies a seat: a human hotseat pilot, or an autonomous AI Pilot driven
 * by the pure decision engine (`engine/ai.ts`) through the view-layer turn
 * controller. Defaults to "human" everywhere so pre-M6 fixtures keep passing.
 */
export type AiController = "human" | "ai";

/**
 * Deterministic AI strategy profile. The two profiles share one rules engine
 * but diverge on cash reserves and risk appetite (see ai.ts) — the divergence
 * is table-driven and unit-tested.
 */
export type AiProfile = "conservative" | "aggressive";

/** One pilot's Setup-screen configuration (view-chosen name/color/icon). */
export interface SetupPlayer {
	readonly name: string;
	/** Opaque view color token (oklch string); the engine never reads it. */
	readonly color: string;
	/** Opaque view icon key (lucide icon name); the engine never reads it. */
	readonly icon: string;
	/** Optional from M6; createGame defaults it to "human" (lossless v1 saves). */
	readonly controller?: AiController;
	/** Optional from M6; createGame defaults it to "conservative". */
	readonly aiProfile?: AiProfile;
}

/** Full match configuration handed to createGame. */
export interface GameConfig {
	readonly players: readonly SetupPlayer[];
	readonly modifiers: SpeedModifiers;
}

/** Hotseat crew size. */
export type PlayerCount = 2 | 3 | 4;

/** A 2d6 roll: two dice, each 1–6. */
export type DiceRoll = readonly [number, number];

export interface Player {
	readonly id: number;
	readonly name: string;
	readonly credits: number;
	/** Ring index 0–27. */
	readonly position: number;
	readonly inBlackHole: boolean;
	/**
	 * Consecutive trapped turns already spent (0 on entry). Increments on each
	 * non-doubles trapped roll; reaching BLACK_HOLE_MAX_TURNS triggers auto-pay.
	 */
	readonly blackHoleTurns: number;
	/** Data stub for Milestone 4+ elimination. M1 never branches on this. */
	readonly isEliminated: boolean;
	/** Opaque view color token (oklch string); empty = view falls back to palette. */
	readonly color: string;
	/** Opaque view icon key (lucide icon name); empty = view falls back to "rocket". */
	readonly icon: string;
	/** Keepable cards held (Escape Thrusters); the engine only gains/consumes them. */
	readonly heldCards: readonly HeldCardId[];
	/** Who flies this seat (M6); defaulted to "human" by createGame. */
	readonly controller: AiController;
	/** AI strategy profile (M6); only read when controller === "ai". */
	readonly aiProfile: AiProfile;
}

/**
 * One live Orbital Auction (M7). Opened when the active pilot passes on an
 * unclaimed Planet/Galaxy (or cannot afford it). Termination is structural:
 * every beat is either a Bid (raises `currentBid`, gated by the bidder's
 * cash) or a Drop (shrinks `activeBidders`) — `turnPlayerId` rotates through
 * the active bidders, so the auction always settles.
 */
export interface AuctionState {
	/** Ring index of the unclaimed Planet/Galaxy under the gavel. */
	readonly index: number;
	/** The printed list price (reference only — the gavel price is the bid). */
	readonly listPrice: number;
	/** The opening bid: the minimum first bid (see auction.ts for the curve). */
	readonly startBid: number;
	/** Highest bid so far; 0 until the first Bid lands. */
	readonly currentBid: number;
	/** Seat ids still in the auction, in bid order (the roster never grows). */
	readonly activeBidders: readonly number[];
	/** The seat whose turn it is to Bid or Drop — guaranteed in activeBidders. */
	readonly turnPlayerId: number;
}

/**
 * One side of a Direct Asset Trade (M7): the assets a pilot puts on the table.
 * Only UN-UPGRADED, UN-MORTGAGED Planets/Galaxies and held Escape Thrusters
 * cards are tradeable; credits are capped by the owner's balance at execution.
 */
export interface TradeAssets {
	/** Credits handed over (0 when none). */
	readonly credits: number;
	/** Ring indices of planets given (all must be owned, bare, and unmortgaged). */
	readonly planetIndexes: readonly number[];
	/** Ring indices of galaxies given (owned and unmortgaged). */
	readonly galaxyIndexes: readonly number[];
	/** Count of Escape Thrusters cards handed over. */
	readonly thrusters: number;
}

/**
 * A Direct Asset Trade offer (M7). Two-sided: `from` is what the proposer
 * hands over, `to` is what the proposer receives. Offers live in the save
 * envelope (one pending offer at a time), never in GameState — they are
 * session state, re-validated against the live board at accept time.
 */
export interface TradeOffer {
	/** The proposing seat (the active pilot when the offer was opened). */
	readonly fromId: number;
	/** The recipient seat. */
	readonly toId: number;
	/** What the proposer gives. */
	readonly from: TradeAssets;
	/** What the proposer receives. */
	readonly to: TradeAssets;
	/** The turnCount when the offer was submitted (UI copy + stale-beat keys). */
	readonly proposedTurn: number;
}

export interface GameState {
	readonly players: readonly Player[];
	readonly currentPlayerIndex: number;
	/** The most recent roll, or null before the first roll of the match. */
	readonly dice: DiceRoll | null;
	/** Number of completed turns (incremented by endTurn). */
	readonly turnCount: number;
	/** Ring index → owner player id. Absent key = unowned. */
	readonly owners: Readonly<Record<number, number>>;
	/** Ring index → upgrade level: 0 none, 1–3 outposts, 4 starbase. Absent = 0. */
	readonly upgrades: Readonly<Record<number, number>>;
	/** Ring index → mortgaged flag. Absent = false. Mortgaged: no rent, no building. */
	readonly mortgaged: Readonly<Record<number, boolean>>;
	/** Append-only activity log (ids are positions in this array). */
	readonly log: readonly LogEntry[];
	/** Unresolved debt, or null. Renders as the Liquidation dialog in the view. */
	readonly liquidation: LiquidationDemand | null;
	/** Winner player id once only one pilot remains; null while the match runs. */
	readonly winner: number | null;
	/** Both card decks: shuffled draw piles + discard piles (M3). */
	readonly decks: Readonly<Record<CardDeck, DeckState>>;
	/**
	 * The live Orbital Auction (M7), or null. While set, the auction owns the
	 * table: rolls, turn ends, purchases, and trades are all blocked by the
	 * engine guards until the auction settles (auction.ts).
	 */
	auction: AuctionState | null;
	/** Active Fast-Pace Modifiers (all false unless the Setup screen enabled them). */
	readonly modifiers: SpeedModifiers;
	/** Completed rounds (0-based; increments when play wraps to the first pilot). */
	readonly round: number;
	/** Settled facts about the most recent roll; null before the first roll. */
	readonly lastRoll: RollOutcome | null;
}
