/**
 * Space Monopoly — core domain types.
 * Pure TypeScript: zero Svelte, DOM, or browser-global imports (see docs/ENGINEERING.md §1).
 */

/** Canonical clockwise ring indices — invariants of the rules (docs/1-overview.md §2). */
export const BOARD_SIZE = 28;
export const EARTH_INDEX = 0;
export const WORMHOLE_ALPHA_INDEX = 7;
export const BLACK_HOLE_INDEX = 14;
export const WORMHOLE_BETA_INDEX = 21;

/** Earth (GO) mission grant awarded when passing or landing on Space 0. */
export const EARTH_GRANT = 200;
/** Canonical starting credit reserve for every commander (M1 constant; economy milestones build on it). */
export const STARTING_CREDITS = 1500;
/** Thruster fuel cost burned to escape the Event Horizon voluntarily. */
export const FUEL_COST = 50;
/** Trapped turns after which the bank auto-pays fuel and frees the ship (3rd trapped turn). */
export const BLACK_HOLE_AUTO_ESCAPE_TURNS = 3;
/** Turn Limit modifier: the match ends when the round would advance past this many rounds. */
export const TURN_LIMIT_ROUNDS = 20;

export type PlayerCount = 2 | 3 | 4;

export type SpaceKind = "property" | "galaxy" | "card" | "earth" | "wormhole" | "blackhole";

/** The two card decks (docs/1-overview.md §2): volatile flares vs. encoded telemetry. */
export type CardDeck = "anomaly" | "subspace";

/** Every card id across both decks (cards.ts owns the definitions and the deck order). */
export type CardId =
	| "anomaly-gravity-surge"
	| "anomaly-hyperjump"
	| "anomaly-solar-flare"
	| "anomaly-ion-storm"
	| "anomaly-micrometeorite"
	| "anomaly-cosmic-ray"
	| "anomaly-solar-wind"
	| "anomaly-comet-tail"
	| "anomaly-radiation-squall"
	| "anomaly-antimatter-echo"
	| "anomaly-magnetar-pulse"
	| "anomaly-nebula-drift"
	| "anomaly-quantum-wake"
	| "anomaly-gravity-well"
	| "subspace-mining-dividend"
	| "subspace-escape-thrusters"
	| "subspace-hull-repair"
	| "subspace-trade-convoy"
	| "subspace-ionized-cargo"
	| "subspace-refuel-discount"
	| "subspace-emergency-grant"
	| "subspace-sensor-upgrade"
	| "subspace-salvage-rights"
	| "subspace-deepspace-toll"
	| "subspace-fleet-support"
	| "subspace-asteroid-bonus"
	| "subspace-cryo-reserve"
	| "subspace-long-range-beacon";

/** Pure effect vocabulary applied by actions.resolveCard — movement effects are terminal
 * for the turn (no chained draws, rent, or buy prompts; see docs/4-milestone-twists.md). */
export type CardEffect =
	| { readonly kind: "collect"; readonly amount: number }
	| { readonly kind: "pay"; readonly amount: number }
	| { readonly kind: "perOutpost"; readonly amount: number }
	| { readonly kind: "moveTo"; readonly index: number }
	| { readonly kind: "moveSteps"; readonly steps: number }
	| { readonly kind: "trap" }
	| { readonly kind: "keep" };

export interface CardDef {
	readonly id: CardId;
	readonly deck: CardDeck;
	readonly title: string;
	/** Orbital Dispatch effect summary shown on the card face and in the Help screen. */
	readonly summary: string;
	readonly effect: CardEffect;
}

/** One deck's draw/discard piles. Draw pops from the front; on empty, the discard pile is
 * reshuffled into it (non-repeating within a cycle — pinned by cards.test.ts). */
export interface DeckPile {
	draw: CardId[];
	discard: CardId[];
}

/** Optional Fast-Pace Modifiers, immutable per match (set at createGame, docs/4-milestone-twists.md). */
export interface SpeedModifiers {
	readonly quickStart: boolean;
	readonly turnLimit: boolean;
	readonly hostileTakeover: boolean;
}

/** A configured fleet seat (custom callsign, hull, livery) supplied by the Setup screen. */
export interface RosterSeat {
	readonly name: string;
	readonly hull: HullId;
	readonly livery: string;
}

export type SectorId =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

/** Bespoke SVG emblem vocabulary (view layer maps ids to inline artwork — no emoji). */
export type EmblemId =
	| "earth"
	| "wormhole"
	| "blackhole"
	| "moon"
	| "galaxy"
	| "anomaly"
	| "subspace"
	| "cratered"
	| "crescent"
	| "planet"
	| "asteroid"
	| "ringed"
	| "ice"
	| "dwarf"
	| "gateway";

/** Base shape shared by every one of the 28 ring spaces. Geometry-agnostic: `index` is the
 * canonical clockwise ring position; rendered grid coordinates are a view-layer concern. */
export interface Space {
	readonly index: number;
	readonly name: string;
	/** Compact callsign-safe label for tight tile plates (never gibberish — a real abbreviation). */
	readonly shortName: string;
	readonly kind: SpaceKind;
	readonly emblem: EmblemId;
	/** CSS custom property carrying this space's sector/corner ribbon color token. */
	readonly ribbonVar: string;
}

/** A priced planetary/moon property with its full rent schedule. */
export interface PropertySpace extends Space {
	readonly kind: "property";
	readonly sector: SectorId;
	readonly price: number;
	/** Rent schedule: [base, 1 outpost, 2 outposts, 3 outposts, starbase]. */
	readonly rentTiers: readonly number[];
}

/** Galaxy / warp gate — rent scales with the galaxies the owner controls (see economy.ts
 * GALAXY_RENT); a single scale schedule replaces per-tile tiers (one source of truth). */
export interface GalaxySpace extends Space {
	readonly kind: "galaxy";
	readonly price: number;
}

/** Event card space; `deck` selects Cosmic Anomaly vs. Subspace Transmission (M3+). */
export interface CardSpace extends Space {
	readonly kind: "card";
	readonly deck: CardDeck;
}

/** Mechanical corner: Earth (GO), Wormhole Alpha/Beta (twin portal pair at 7/21), Black Hole. */
export interface CornerSpace extends Space {
	readonly kind: "earth" | "wormhole" | "blackhole";
}

/** Discriminated union of all rendered space variants. */
export type SpaceVariant = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

/** The four bespoke hull classes (docs/DESIGN-BRIEF.md §4). */
export type HullId = "vanguard" | "cassini" | "helios" | "aegis";

export interface Player {
	readonly id: number;
	readonly name: string;
	readonly hull: HullId;
	/** Livery hex color used to tint the ship token and HUD chips. */
	readonly livery: string;
	position: number;
	credits: number;
	inBlackHole: boolean;
	/** Trapped turns elapsed; auto-escape fires at BLACK_HOLE_AUTO_ESCAPE_TURNS. */
	blackHoleTurns: number;
	/** Eliminated by bankruptcy: skipped in turn order, holdings transferred on elimination. */
	bankrupt: boolean;
	/** Kept cards (Escape Thrusters). Kept cards leave the deck entirely until spent. */
	hand: readonly CardId[];
}

/** Per-tile ownership record keyed by ring index. `outposts` 0–3 are Outposts; 4 is the
 * Starbase tier (unlocked only while the owner holds the full, unmortgaged color pair). */
export interface OwnedTile {
	readonly ownerId: number;
	outposts: 0 | 1 | 2 | 3 | 4;
	mortgaged: boolean;
}

/** Mandatory on-landing decisions (docs/3-milestone-economy.md). The engine pauses in the
 * `decision` phase until the view layer resolves the prompt with a pure action. */
export type Prompt =
	| { readonly kind: "buy"; readonly spaceIndex: number }
	| { readonly kind: "upgrade"; readonly spaceIndex: number }
	| { readonly kind: "liquidation"; readonly debt: number; readonly creditorId: number | null }
	| { readonly kind: "draw"; readonly deck: CardDeck; readonly cardId: CardId }
	| {
			readonly kind: "takeover";
			readonly spaceIndex: number;
			readonly price: number;
			readonly ownerId: number;
	  }
	| { readonly kind: "auction"; readonly spaceIndex: number };

export type TurnPhase = "awaiting-roll" | "decision" | "awaiting-end";

/**
 * M7 Orbital Auction (docs/8-milestone-trading-auctions.md §1): opened whenever a
 * commander declines (or cannot afford) an unclaimed Planet/Galaxy. Every solvent
 * commander is a bidder — the landing commander included — and acts in seat order.
 * Seat invariant: player `id` equals the seat index (createGame guarantees it), so
 * bidder ids and roster indices are interchangeable; the field names say "Id" to
 * keep the vocabulary explicit.
 */
export interface AuctionState {
	readonly spaceIndex: number;
	/** Opening bid (10% of list price, floored at 10 CR) and the per-raise increment. */
	readonly startingBid: number;
	readonly minIncrement: number;
	/** 0 until the first bid lands. */
	currentBid: number;
	/** Player id of the standing high bid (null when nobody has bid yet). */
	highBidderId: number | null;
	/** Solvent bidders still in, in seat order (ids). */
	readonly activeBidders: readonly number[];
	/** The bidder whose turn to act right now (player id). */
	toActId: number;
}

/** One side of a trade offer: what its owner hands over. */
export interface TradeLeg {
	/** Credits handed to the counterparty (0 when the leg only moves assets). */
	readonly credits: number;
	/** Un-upgraded, unmortgaged Planet/Galaxy ring indices handed over. */
	readonly spaceIndices: readonly number[];
	/** Kept Escape Thrusters cards handed over (count, not ids — the deck holds one). */
	readonly thrusters: number;
}

/** M7 Direct Asset Trade offer (docs/8 §2). `fromId` proposes, `toId` receives.
 * Lives in GameState (`state.trade`) so a pending offer survives reloads. */
export interface TradeOffer {
	readonly fromId: number;
	readonly toId: number;
	readonly from: TradeLeg;
	readonly to: TradeLeg;
}

/** Pending trade session — a thin carrier over the offer (the engine owns the state). */
export interface TradeSession {
	readonly offer: TradeOffer;
}

export interface GameState {
	readonly players: readonly Player[];
	currentPlayerIndex: number;
	readonly phase: TurnPhase;
	/** Match round — increments when the turn scan wraps past commander 0's seat
	 * (eliminated players are skipped, but the wrap past their seat still advances the round). */
	readonly round: number;
	/** Mission Dispatch Log lines (newest last), dispatch voice per DESIGN-BRIEF §7. */
	readonly log: readonly string[];
	/** Ring index → ownership record. Absent entry = unowned. */
	readonly ownership: Readonly<Record<number, OwnedTile>>;
	/** Mandatory decision currently awaiting the active commander (null when none). */
	readonly prompt: Prompt | null;
	/** Winner id once ≤1 non-bankrupt commanders remain; freezes the match. */
	readonly winnerId: number | null;
	/** Shuffled draw/discard piles for both decks (shuffled once per match, docs/4-milestone-twists.md). */
	readonly decks: Record<CardDeck, DeckPile>;
	/** Fast-Pace Modifiers configured at match start (immutable). */
	readonly modifiers: SpeedModifiers;
	/** M7: live Orbital Auction (null when no auction is running). */
	readonly auction: AuctionState | null;
	/** M7: pending trade offer awaiting the recipient's verdict (null when none). */
	readonly trade: TradeSession | null;
}

export interface DiceRoll {
	readonly dice: readonly [number, number];
	readonly total: number;
	readonly doubles: boolean;
}

/** Which mechanism freed a trapped ship (thruster = kept Escape Thrusters card spent free). */
export type EscapeMethod = "doubles" | "thruster" | "fuel" | "timeout";

/** Staged beats of a single turn — the choreography director consumes these without
 * re-deriving rules (engine stays the single source of truth). */
export interface TurnEvents {
	readonly playerIndex: number;
	readonly roll: DiceRoll;
	/** Tiles stepped in order, ending at the landing tile *before* any wormhole warp. */
	readonly path: readonly number[];
	/** Final settled tile after any warp (equals last path tile when no warp fired). */
	readonly landed: number;
	readonly passedEarth: boolean;
	readonly warp: { readonly from: number; readonly to: number } | null;
	/** True when the ship was captured by the Black Hole this turn. */
	readonly trapped: boolean;
	readonly escaped: { readonly method: EscapeMethod } | null;
	/** True when the trapped ship could not afford fuel and holds at the Event Horizon. */
	readonly held: boolean;
	readonly dispatch: readonly string[];
}

export interface TurnResult {
	readonly state: GameState;
	readonly events: TurnEvents;
}

/** Injectable random source — the determinism contract for tests and E2E seeds. */
export type Rng = () => number;
