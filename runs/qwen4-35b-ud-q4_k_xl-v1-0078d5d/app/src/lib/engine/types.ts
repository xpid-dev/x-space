/**
 * Core domain types for the Space Monopoly engine.
 * Pure TypeScript — no Svelte or DOM imports allowed in `src/lib/engine/`.
 */

export const BOARD_SIZE = 28;

/** Number of players supported in hotseat mode. */
export type PlayerCount = 2 | 3 | 4;

/** The 8 symmetrical color groups (pairs) of the board. */
export type ColorGroupId =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian"
	| "ringed"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

/** Fixed identity shared by every board space. */
export interface SpaceBase {
	/** Board index, 0..27 (clockwise from Earth). */
	readonly index: number;
	readonly name: string;
	/** Row in the 8x8 grid, 0 = top row. */
	readonly row: number;
	/** Column in the 8x8 grid, 0 = left column. */
	readonly col: number;
}

export interface PropertySpace extends SpaceBase {
	readonly kind: "property";
	readonly group: ColorGroupId;
	readonly price: number;
	/** Rent tiers: [base, 1 outpost, 2 outposts, starbase]. */
	readonly rents: readonly [number, number, number, number];
}

export interface GalaxySpace extends SpaceBase {
	readonly kind: "galaxy";
	readonly price: number;
	/** Base rent; scales with the number of Galaxies the owner controls. */
	readonly baseRent: number;
}

export interface CardSpace extends SpaceBase {
	readonly kind: "card";
	/** Which deck this space draws from. */
	readonly deck: "anomaly" | "transmission";
}

/** Earth (GO) — collect the Mission Grant when passing or landing. */
export interface EarthSpace extends SpaceBase {
	readonly kind: "earth";
	readonly grant: number;
}

/** Wormhole — warps the ship `WORMHOLE_WARP` spaces forward on landing. */
export interface WormholeSpace extends SpaceBase {
	readonly kind: "wormhole";
	/** Index of the destination wormhole. */
	readonly target: number;
}

/** Black Hole (Jail) — traps the ship in the Event Horizon. */
export interface BlackHoleSpace extends SpaceBase {
	readonly kind: "blackhole";
}

export type Space =
	| PropertySpace
	| GalaxySpace
	| CardSpace
	| EarthSpace
	| WormholeSpace
	| BlackHoleSpace;

/** Corner spaces are the special mechanic spaces (Earth, wormholes, Black Hole). */
export type CornerSpace = EarthSpace | WormholeSpace | BlackHoleSpace;

/** Stable key used by the UI layer to pick player colors. */
export type PlayerColor = "cyan" | "amber" | "fuchsia" | "emerald";

/** Stable key used by the UI layer to pick ship icons. */
export type PlayerIcon = "rocket" | "satellite" | "orbit" | "radar";

export interface Player {
	readonly id: number;
	readonly name: string;
	readonly color: PlayerColor;
	readonly icon: PlayerIcon;
	/** Current board index, 0..27. */
	position: number;
	credits: number;
	/** True while trapped in the Black Hole's Event Horizon. */
	inBlackHole: boolean;
	/** Failed escape rolls spent in the Black Hole this stint. */
	blackHoleTurns: number;
	/** True once eliminated after an unpayable debt; skipped in turn order. */
	bankrupt: boolean;
	/** Keepable card ids held by this player (e.g. Escape Thrusters). */
	cards: string[];
}

/** Per-space ownership record for buyable spaces (planets, moons & Galaxies). */
export interface OwnedProperty {
	/** Id of the owning player. */
	owner: number;
	/** Mortgaged properties collect no rent and were sold back at 50%. */
	mortgaged: boolean;
	/** Built Outposts, 0..3. */
	outposts: number;
	/** True when the tier-4 Starbase stands here (requires the full color pair). */
	starbase: boolean;
}

/**
 * A decision the active player must resolve before the game continues.
 * `buy`/`upgrade` are optional landing prompts; `liquidation` blocks all
 * progress until the debt is settled or bankruptcy is declared.
 */
export type PendingDecision =
	| { kind: "buy"; spaceIndex: number }
	| { kind: "upgrade"; spaceIndex: number }
	| { kind: "takeover"; spaceIndex: number; price: number }
	| { kind: "liquidation"; amount: number; creditorId: number | null };

export interface DiceResult {
	readonly die1: number;
	readonly die2: number;
	readonly total: number;
	readonly isDoubles: boolean;
}

/**
 * `roll` — waiting for the active player to roll (and optionally pay fuel).
 * `end` — the move has been resolved; the player must end their turn.
 */
export type TurnPhase = "roll" | "end";

/** Which interstellar card deck a card or space belongs to. */
export type DeckId = "anomaly" | "transmission";

/**
 * Shuffled, non-repeating draw/discard state for one card deck.
 * `drawPile[0]` is the next card drawn; exhausted decks reshuffle from
 * their discard pile.
 */
export interface DeckState {
	drawPile: string[];
	discardPile: string[];
}

/** Optional pre-game Fast-Pace Modifiers selected during setup. */
export interface SpeedModifiers {
	/** Deal 2 random unowned properties to each player at game start. */
	quickStart: boolean;
	/** End the match after the final round; highest net worth wins. */
	turnLimit: boolean;
	/** Landing on an opponent's un-upgraded planet allows a 2× buyout. */
	hostileTakeover: boolean;
}

/** Why the match ended (null while still in progress). */
export type GameEnding = "last-standing" | "turn-limit";

/** One visual hop a ship takes during a movement (recorded for the UI). */
export interface MovementStep {
	/** Board index the ship hops onto. */
	tile: number;
	/** True when this hop is a wormhole jump (rendered as a hyperspace streak). */
	warp: boolean;
}

/**
 * Visual description of the ship movement produced by a single turn
 * resolution. Pure presentation data — the rules are already fully applied
 * to the game state; the UI (Enhanced Visuals) replays this as animation.
 */
export interface MovementReport {
	/** Id of the player whose ship moved. */
	playerId: number;
	/** Tile the ship departed from (before the first hop). */
	from: number;
	/** Ordered hops from the departure tile to the final resting tile. */
	steps: MovementStep[];
	/** True when at least one hop was a wormhole jump. */
	warped: boolean;
	/** Wormhole tile the ship jumped from, or null when no warp occurred. */
	warpFrom: number | null;
	/** True when the ship passed or landed on Earth and collected the grant. */
	earthGrant: boolean;
	/** True when the ship was captured by the Black Hole this turn. */
	captured: boolean;
}

export interface GameState {
	readonly playerCount: PlayerCount;
	players: Player[];
	currentPlayerIndex: number;
	/** Full rounds completed; increments when play wraps to player 0. */
	turnNumber: number;
	phase: TurnPhase;
	/** Most recent dice roll, kept for display until the next roll. */
	dice: DiceResult | null;
	/** Recent human-readable event log entries (oldest first, capped). */
	log: string[];
	/** Ownership records keyed by board space index. */
	ownership: Record<number, OwnedProperty>;
	/** Decision awaiting the active player, or null when nothing is pending. */
	pending: PendingDecision | null;
	/** Id of the winning player once the match is decided; else null. */
	winner: number | null;
	/** How the match ended, or null while still in progress. */
	endingReason: GameEnding | null;
	/** Active Fast-Pace Modifiers for this match. */
	speed: SpeedModifiers;
	/** Most recently drawn card, kept for the dialog until dismissed. */
	lastCard: { deck: DeckId; cardId: string } | null;
	/**
	 * Movement report for the most recent turn resolution, consumed by the
	 * Enhanced Visuals animation layer. Null when the last roll moved nothing
	 * (e.g. a failed Black Hole escape roll).
	 */
	lastMovement: MovementReport | null;
	/** Draw/discard piles for both interstellar card decks. */
	decks: Record<DeckId, DeckState>;
}
