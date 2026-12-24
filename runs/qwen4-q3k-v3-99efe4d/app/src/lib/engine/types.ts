/**
 * Core domain types for Space Monopoly.
 *
 * Pure TypeScript — no Svelte, DOM, or browser globals may ever be imported
 * here (enforced by the architecture boundary gate). The engine is
 * geometry-agnostic: spaces are identified by their clockwise ring index
 * (0–27), never by rendered grid coordinates.
 */

/** Number of spaces in the clockwise ring — an invariant of the game rules. */
export const BOARD_SIZE = 28;

/** Canonical corner indices (ring invariants). */
export const EARTH_INDEX = 0;
export const WORMHOLE_ALPHA_INDEX = 7;
export const BLACK_HOLE_INDEX = 14;
export const WORMHOLE_BETA_INDEX = 21;

/** Credits awarded for passing or landing on Earth (the Mission Grant). */
export const EARTH_GRANT = 200;

/** Credits every ship starts with. */
export const STARTING_CREDITS = 1500;

/** Credits burned to escape the Black Hole by paying fuel. */
export const FUEL_COST = 50;

/**
 * Trapped turns before the Black Hole auto-pays fuel and flings the ship out.
 * Counted as: trapped turn 1 and 2 are waits; on trapped turn 3 the engine
 * auto-pays FUEL_COST, frees the ship, and moves it by the rolled sum.
 */
export const BLACK_HOLE_MAX_TURNS = 3;

export type PlayerCount = 2 | 3 | 4;

/** Discriminator for the special corner spaces. */
export type CornerKind = "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";

/** The two card decks. */
export type DeckKind = "anomaly" | "transmission";

/**
 * Ship identity, carried by the engine as opaque data. The engine never
 * interprets colors or icon ids — the view layer maps them to swatches and
 * Lucide components (see `src/lib/components/board/palette.ts`).
 */
export interface ShipConfig {
	readonly color: string;
	readonly icon: string;
}

/** Default hulls for the 2–4 ship crew: four neon colors, rocket class. */
export const DEFAULT_SHIPS: readonly ShipConfig[] = [
	{ color: "#38bdf8", icon: "rocket" },
	{ color: "#f472b6", icon: "rocket" },
	{ color: "#a3e635", icon: "rocket" },
	{ color: "#fbbf24", icon: "rocket" },
];

/** Identifier of one card instance (the registry lives in `cards.ts`). */
export type CardId = string;

/**
 * What a card does when resolved — a discriminated union so the engine can
 * apply every effect without stringly-typed branches. `amount` signs: credit
 * and tithe values are credits moved *toward* the drawer (negative = paid);
 * move values are clockwise ring steps (negative = backward).
 */
export type CardEffect =
	| { readonly kind: "none" }
	| { readonly kind: "credit"; readonly amount: number }
	| { readonly kind: "move-to"; readonly index: number }
	| { readonly kind: "move-by"; readonly steps: number }
	| { readonly kind: "pay-per-tier"; readonly amount: number }
	| { readonly kind: "tithe"; readonly amount: number }
	| { readonly kind: "keep" };

/** One card definition: identity, deck, presentation copy, and effect. */
export interface CardDef {
	readonly id: CardId;
	readonly deck: DeckKind;
	readonly title: string;
	readonly text: string;
	readonly effect: CardEffect;
}

/**
 * One deck: a draw pile and a discard pile of card ids. Kept cards (Escape
 * Thrusters) live on the player and never re-enter either pile until the
 * match ends. Serializable as-is — safe for Milestone 4 persistence.
 */
export interface DeckState {
	readonly drawPile: readonly CardId[];
	readonly discardPile: readonly CardId[];
}

/** Both decks, keyed by kind. */
export type DecksState = Readonly<Record<DeckKind, DeckState>>;

/**
 * Optional Fast-Pace Modifiers. All default to OFF — a modifier is never
 * silently enabled (spec integrity rule).
 */
export interface Modifiers {
	readonly quickStart: boolean;
	readonly turnLimit: boolean;
	readonly hostileTakeover: boolean;
}

/**
 * Milestone 6 seat configuration. Every seat is either a Human or an AI
 * Pilot; AI seats additionally carry a deterministic strategy profile.
 * Pure data — serializable, safe for persistence, and replayed by Rematch
 * through the REV-1 cached-options contract.
 */
export type SeatController = "human" | "ai";

/** AI strategy profiles — see `src/lib/engine/ai.ts` for the policies. */
export type AiProfile = "conservative" | "aggressive";

/** Setup-screen configuration handed to the engine at launch (and cached by
 * the store so Rematch replays the same roster — the REV-1 contract).
 * Pure data: serializable, safe for Milestone 4 persistence.
 */
export interface StartOptions {
	readonly names?: readonly string[];
	readonly ships?: readonly ShipConfig[];
	readonly modifiers?: Partial<Modifiers>;
	/** Per-seat controller type; missing entries default to Human. */
	readonly controllers?: readonly SeatController[];
	/** Per-seat AI profile (only read for AI seats). */
	readonly aiProfiles?: readonly AiProfile[];
}

/**
 * A landing decision the player must resolve before ending the turn. Lives in
 * the engine (not the store) so the headless balance simulation resolves
 * turns through the exact same code path the reactive store uses.
 */
export type LandingPrompt =
	| { readonly kind: "buy"; readonly spaceIndex: number }
	| { readonly kind: "upgrade"; readonly spaceIndex: number }
	| { readonly kind: "card"; readonly deck: DeckKind; readonly cardId: CardId }
	| {
			readonly kind: "takeover";
			readonly spaceIndex: number;
			readonly price: number;
			readonly ownerId: number;
	  };

/**
 * A Turn-Limit match ends once this many rounds have completed: the match
 * settles the moment the turn order wraps past round {TURN_LIMIT_ROUNDS}.
 */
export const TURN_LIMIT_ROUNDS = 20;

/** How the match reached its end — drives the Victory modal copy. */
export type VictoryReason = "elimination" | "round-limit";

/** The eight symmetrical planet color groups (2 properties each). */
export type ColorGroup =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

export interface CornerSpace {
	readonly kind: "corner";
	readonly corner: CornerKind;
	readonly name: string;
}

export interface PropertySpace {
	readonly kind: "property";
	readonly name: string;
	readonly colorGroup: ColorGroup;
	readonly price: number;
	/**
	 * Rent tiers indexed by upgrade level: bare land, 1 Outpost, 2 Outposts,
	 * 3 Outposts, Starbase. Owning the full color pair doubles the rent.
	 */
	readonly rent: readonly [number, number, number, number, number];
}

export interface GalaxySpace {
	readonly kind: "galaxy";
	readonly name: string;
	readonly price: number;
	/** Base rent; scales with how many Galaxies the owner controls (later milestone). */
	readonly baseRent: number;
}

export interface CardSpace {
	readonly kind: "card";
	readonly name: string;
	readonly deck: DeckKind;
}

export type Space = CornerSpace | PropertySpace | GalaxySpace | CardSpace;

/** Upgrade tier on an owned planet/moon: 0–3 Outposts, then a Starbase. */
export type UpgradeLevel = 0 | 1 | 2 | 3 | "starbase";

/** Outposts buildable on any owned planet without holding the full color pair. */
export const OUTPOST_MAX = 3;

/** Ownership record for one property space (ring index keys the map). */
export interface PropertyRecord {
	readonly ownerId: number;
	readonly upgrades: UpgradeLevel;
	readonly mortgaged: boolean;
}

/** Ownership map: ring index → record. An absent key means unowned. */
export type Ownership = Readonly<Record<number, PropertyRecord>>;

/** Match phase: `playing` until a single solvent player remains. */
export type GamePhase = "playing" | "victory";

/**
 * Milestone 7 — an Orbital Auction in flight. Triggered when the active pilot
 * passes on (or cannot afford) an unclaimed Planet/Galaxy. Bidding advances
 * clockwise starting from the player after the passer; every solvent pilot
 * whose credits cover the opening bid is eligible — **including the passer**
 * (in a 2-player crew that is what makes an auction possible at all).
 *
 * Resolution contract (pinned by `auction.test.ts`):
 *  - the auction closes the moment `eligible` shrinks to ≤ 1;
 *  - a winner exists only if someone actually bid — the high bidder (still in
 *    the auction; dropping voids a bid) pays `highBid` and takes the deed;
 *  - zero bids (everyone dropped, or the sole survivor never bid) leave the
 *    space unowned.
 * Termination is structural: bids strictly increase and cap at the bidder's
 * credits, while drops irreversibly shrink `eligible` — no rng, no deadlock.
 */
export interface AuctionState {
	/** Ring index of the unclaimed space under auction. */
	spaceIndex: number;
	/** List price of the space. */
	listPrice: number;
	/** Opening bid: 10% of list price, floored at `AUCTION_MIN_INCREMENT`. */
	minBid: number;
	/** Each raise adds `increment` (custom bids may exceed it). */
	increment: number;
	/** Highest bid placed so far; 0 before the first bid. */
	highBid: number;
	/** Player id of the high bidder; null before the first bid. */
	highBidderId: number | null;
	/** Solvent player ids still in the auction, ascending (bid order). */
	eligible: readonly number[];
	/** Index into `eligible` of the bidder who must act now. */
	pointer: number;
}

/**
 * Milestone 7 — a Direct Asset Trade proposal. Direction is explicit:
 * `creditsA` / `spacesA` / `thrusters` flow proposer → recipient; `creditsB` /
 * `spacesB` flow recipient → proposer. Only un-upgraded, unmortgaged
 * Planets/Galaxies are tradable (validated in `trade.ts`); System Bonus and
 * net worth are derived from `ownership`, so an executed trade recalculates
 * them for free.
 */
export interface TradeProposal {
	readonly proposerId: number;
	readonly recipientId: number;
	/** Credits the proposer hands to the recipient. */
	readonly creditsA: number;
	/** Credits the recipient hands to the proposer. */
	readonly creditsB: number;
	/** Ring indices of the proposer's worlds transferred to the recipient. */
	readonly spacesA: readonly number[];
	/** Ring indices of the recipient's worlds transferred to the proposer. */
	readonly spacesB: readonly number[];
	/** How many Escape Thrusters the proposer hands over. */
	readonly thrusters: number;
}

/**
 * Outstanding debt owed by the current player. `creditorId` is null when the
 * debt is owed to the bank (e.g. Black Hole fuel); otherwise it is owed to
 * that player. `GameState.debt` is null while the player is solvent.
 */
export interface Debt {
	readonly amount: number;
	readonly creditorId: number | null;
}

export interface Player {
	readonly id: number;
	readonly name: string;
	/** Clockwise ring index 0–27. */
	readonly position: number;
	readonly credits: number;
	readonly inBlackHole: boolean;
	/** Trapped turns accumulated; 0 when free. */
	readonly blackHoleTurns: number;
	/** True once eliminated by bankruptcy; skipped in turn order. */
	readonly bankrupt: boolean;
	/** Hull identity (opaque color/icon data — interpreted by the view). */
	readonly ship: ShipConfig;
	/**
	 * Kept cards (Escape Thrusters). Removed from the deck cycle at draw time
	 * and consumed one per Black Hole entry; they leave the game at match end.
	 */
	readonly keptCards: readonly CardId[];
}

/** A pair of six-sided die results. */
export type DiceRoll = readonly [number, number];

/** Match state. Milestone 1 added movement; Milestone 2 adds economy. */
export interface GameState {
	readonly players: readonly Player[];
	readonly currentPlayerIndex: number;
	/** Dice of the most recent roll, or null before the first roll of a turn. */
	readonly dice: DiceRoll | null;
	/** Property ownership keyed by ring index; empty until something is bought. */
	readonly ownership: Ownership;
	/** `playing` until one solvent player remains, then `victory`. */
	readonly phase: GamePhase;
	/** Winner's player id once `phase === "victory"`; otherwise null. */
	readonly winnerId: number | null;
	/** How the match ended; null while playing. */
	readonly victoryBy: VictoryReason | null;
	/** Debt the current player must settle or go bankrupt over; null when solvent. */
	readonly debt: Debt | null;
	/** Optional Fast-Pace Modifiers chosen at setup (default: all off). */
	readonly modifiers: Modifiers;
	/** Current round; starts at 1 and increments when the turn order wraps. */
	readonly round: number;
	/** The two card decks (draw/discard piles). */
	readonly decks: DecksState;
	/**
	 * Milestone 7: an Orbital Auction in flight, or null. Persisted on the
	 * GameState (save schema v3) so a mid-auction reload resumes the bidding.
	 */
	readonly auction: AuctionState | null;
	/**
	 * Milestone 7: a Direct Asset Trade awaiting the recipient's decision,
	 * or null. While set, the turn is locked (no roll / no end turn) until the
	 * offer is accepted, declined, or withdrawn.
	 */
	readonly pendingTrade: TradeProposal | null;
}

/**
 * The single nondeterminism seam. `rollDiceAndMove` derives both die faces
 * from consecutive `rng()` values in [0, 1): `face = 1 + floor(rng() * 6)`.
 * Tests and the browser dice test-seam inject deterministic generators; the
 * default is `Math.random`.
 */
export type Rng = () => number;
