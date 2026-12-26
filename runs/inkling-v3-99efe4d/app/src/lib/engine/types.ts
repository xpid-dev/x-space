/**
 * Core engine types for Space Monopoly.
 *
 * These types are intentionally geometry-agnostic: they describe ring order
 * (indices 0–27 clockwise, corners at 0/7/14/21), never a rendered grid.
 * Rendered geometry lives in the view layer (`src/lib/components/board/`).
 *
 * Zero Svelte or DOM imports — the engine must stay pure TypeScript.
 */

export type PlayerCount = 2 | 3 | 4;

export type CornerMechanics = "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";

export interface BaseSpace {
	/** Ring index, 0–27. Earth = 0, Wormhole Alpha = 7, Black Hole = 14, Wormhole Beta = 21. */
	index: number;
	name: string;
}

export interface PropertySpace extends BaseSpace {
	type: "property";
	group: string;
	basePrice: number;
	/** Rent tiers: [outpost, outpost x2, starter starbase]... kept small for M1. */
	rentTiers: number[];
}

export interface GalaxySpace extends BaseSpace {
	type: "galaxy";
	group: string;
}

export interface CardSpace extends BaseSpace {
	type: "card";
	deck: "anomaly" | "transmission";
}

export interface CornerSpace extends BaseSpace {
	type: "corner";
	mechanic: CornerMechanics;
}

export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

/** Buyable spaces — properties and galaxies. */
export type BuyableSpace = PropertySpace | GalaxySpace;

export interface PlayerState {
	id: number;
	name: string;
	/** Ring index 0–27 (final position after warp/trap). */
	position: number;
	credits: number;
	inBlackHole: boolean;
	/** Number of trapped turns survived since the player was trapped (0 = just trapped). */
	blackHoleTurns: number;
	/** True once the player has gone bankrupt (game over for this player). */
	bankrupt: boolean;
	/** Escape Thrusters cards held — free Black Hole exits (one per trapped turn). */
	escapeThrusters: number;
}

export interface DiceState {
	first: number;
	second: number;
	total: number;
}

export interface MoveRecord {
	/** Index into `players` — the player who moved. */
	player: number;
	/** Starting ring index (before the move). */
	from: number;
	/** Final ring index (after warp/trap). */
	to: number;
	/** Cells visited, excluding `from`, including `to` (warp destination included). */
	path: number[];
	/** Credits earned by touching Earth during the move (pass or land). */
	earthCredits: number;
	/** Dice total rolled (0 for fuel-escape moves that rolled no dice). */
	roll: number;
	/** The two dice, or null when no dice were rolled (fuel escape). */
	dice: [number, number] | null;
	/** Raw cell the player landed on before any wormhole warp (7, 14, or 21 for corners). */
	landedOn: number;
	/** True when the player warped through a wormhole (final position differs from landedOn). */
	warped: boolean;
	/** True when the player is in the Black Hole after this move. */
	trapped: boolean;
}

/** Ownership record for a space (property or galaxy). */
export interface SpaceOwnership {
	/** Player id who owns the space. */
	ownerId: number;
	/** Outpost count, 0..3 (properties only; galaxies are always 0). */
	outposts: number;
	/** Starbase (tier 4) built on a property — replaces Outposts (5th tier). */
	starbase: boolean;
}

/** One auction seat slot — is this player still in the auction? */
export interface AuctionSlot {
	/** Player index (seat position) in the match. */
	player: number;
	active: boolean;
}

/**
 * A pending Orbital Auction — every field is plain data (never a function)
 * so the state survives a save/reload byte-identically. The auction exists
 * only while an unowned space is being bid on; the instant it closes the
 * field is set back to null and the ownership write is already applied.
 */
export interface AuctionState {
	/** Space index being auctioned (unowned, buyable). */
	index: number;
	/** Lowest bid accepted at the open (rounded to 5, min 10 CR). */
	minBid: number;
	/** Mandatory increment over the current bid (rounded to 5). */
	increment: number;
	/** Highest bid placed so far (null before the first bid). */
	currentBid: number | null;
	/** Player index who placed the current highest bid (null before any bid). */
	highBidder: number | null;
	/** Number of bids placed so far (capped by MAX_AUCTION_BIDS). */
	bidCount: number;
	/** Every eligible seat + whether they are still active in the auction. */
	seats: AuctionSlot[];
	/** Player index whose turn it is to act (lowest-index active seat, round-robin). */
	actor: number;
}

/** Assets that can move in a trade. Credits/spaces/thrusters are plain data. */
export interface TradeAssets {
	/** Credits sent. */
	credits: number;
	/** Space indices sent (un-upgraded properties and galaxies). */
	spaces: number[];
	/** Escape Thrusters cards sent. */
	thrusters: number;
}

/**
 * A pending Trade offer awaiting the recipient's review. The sender is
 * always the active player; while this state is non-null the match is held
 * (no rolls, no end turns, no buys — the trade dialog owns the turn). The
 * only status in v3 is "offered" — acceptance/declining clears the field.
 */
export interface TradeState {
	/** Player index offering the trade (always the active player). */
	sender: number;
	/** Player index reviewing the offer. */
	recipient: number;
	/** Assets the sender gives to the recipient. */
	give: TradeAssets;
	/** Assets the recipient gives back to the sender. */
	want: TradeAssets;
	/** Always "offered" in v3 — the field exists to restore losslessly. */
	status: "offered";
}

/**
 * One bounded log entry. Entries are content strings that legitimately repeat
 * within the window ("Player 1 rolled 7 → landed on Vesta" can appear twice),
 * so the HUD keys its list on the monotonic `id`, never on `text`.
 */
export interface LogEntry {
	/** Monotonic, unique per match (see GameState.logSeq). */
	id: number;
	text: string;
}

/** Fast-Pace Modifiers — optional pre-game toggles (all default off). */
export interface Modifiers {
	/** Deal 2 random unowned properties to each player at game start. */
	quickStart: boolean;
	/** End the match after 20 rounds; highest net worth wins (tie → lowest index). */
	turnLimit: boolean;
	/** Landing on an opponent's un-upgraded property allows a 2× takeover. */
	hostileTakeover: boolean;
}

/** What a card effect does to match state (applied immediately, atomically). */
export type CardEffect =
	| { kind: "gain"; credits: number }
	| { kind: "pay"; credits: number }
	| { kind: "payPerOutpost"; per: number }
	| { kind: "payPerGalaxy"; per: number }
	| { kind: "advanceCells"; cells: number }
	| { kind: "moveBackCells"; cells: number }
	| { kind: "moveTo"; target: number }
	| { kind: "keep" };

/** Static definition of one card in either deck. */
export interface CardDef {
	id: string;
	deck: "anomaly" | "transmission";
	name: string;
	description: string;
	summary: string;
	/** Lucide icon name (view-layer maps it to a component — engine never renders). */
	icon: string;
	effect: CardEffect;
}

/** Runtime deck bookkeeping. Deck/discard hold card indices into the deck's static list. */
export interface DeckState {
	deck: number[];
	discard: number[];
	/** True once the first draw has shuffled the deck (lazily). */
	shuffled: boolean;
}

export interface CardsState {
	anomaly: DeckState;
	transmission: DeckState;
}

/** A card drawn during the most recent move — cleared on dismissal or the next move. */
export interface LastCard {
	card: CardDef;
	player: number;
}

export interface GameState {
	/** Engine schema version — 4 adds auctions/trades (v3 = Milestone 6). */
	version: 4;
	players: PlayerState[];
	currentPlayerIndex: number;
	dice: DiceState | null;
	lastMove: MoveRecord | null;
	/** Ownership keyed by space index (properties and galaxies). */
	ownership: Record<number, SpaceOwnership>;
	/** Index of the winning player once the match is over, else null. */
	winnerIndex: number | null;
	/** Bounded narrative feed (newest last), capped at a few entries for the HUD. */
	log: LogEntry[];
	/** Next monotonic log id (one past the highest id ever issued this match). */
	logSeq: number;
	/** Both card decks (canonical order until first draw lazy-shuffles). */
	cards: CardsState;
	/** 1-based round counter; increments once per table wrap in endTurn. */
	round: number;
	/** Fast-Pace Modifiers for this match. */
	modifiers: Modifiers;
	/** Card drawn on the most recent card-landing (null between rolls/after dismissal). */
	lastCard: LastCard | null;
	/** Pending Orbital Auction (null when none is open). */
	pendingAuction: AuctionState | null;
	/** Pending Trade offer awaiting the recipient's review (null when none). */
	pendingTrade: TradeState | null;
}

export interface MoveResult {
	state: GameState;
	move: MoveRecord;
}
