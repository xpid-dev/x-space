export type PlayerId = 0 | 1 | 2 | 3;

export type ShipIcon = "rocket" | "satellite" | "orbit" | "star" | "radar" | "compass";

/** Optional pre-game Speed Modifiers. All default off; never enabled silently. */
export interface SpeedModifiers {
	quickStart: boolean;
	turnLimit: boolean;
	hostileTakeover: boolean;
}

export type ControllerType = "human" | "ai";

export type AiProfile = "conservative" | "aggressive";

export interface Player {
	id: PlayerId;
	name: string;
	color: string;
	icon: ShipIcon;
	/** Who drives this seat. Human seats always have `aiProfile: null`. */
	controller: ControllerType;
	aiProfile: AiProfile | null;
	position: number;
	credits: number;
	inBlackHole: boolean;
	blackHoleTurns: number;
	bankrupt: boolean;
}

export interface Ownership {
	ownerId: PlayerId;
	outposts: 0 | 1 | 2 | 3;
	starbase: boolean;
	mortgaged: boolean;
}

export type DeckId = "cosmic-anomaly" | "subspace";

/** Deck-scoped card id, e.g. "cosmic-anomaly:gravity-surge". */
export type CardId = string;

export interface DeckState {
	drawPile: CardId[];
	discardPile: CardId[];
}

/**
 * A pending decision that blocks the turn. Set only by rollDiceAndMove on the
 * final (post-warp) landing; cleared exactly once by the matching transition.
 * Liquidation amounts are frozen at creation: later sell/mortgage actions
 * settle against this amount, never a recalculated rent.
 */
export type PendingAction =
	| { type: "buy"; playerId: PlayerId; index: number }
	| { type: "upgrade"; playerId: PlayerId; index: number }
	| {
			type: "liquidation";
			playerId: PlayerId;
			creditorId: PlayerId;
			amount: number;
			index: number;
	  }
	| { type: "card"; playerId: PlayerId; deck: DeckId; cardId: CardId }
	| {
			type: "takeover";
			playerId: PlayerId;
			creditorId: PlayerId;
			index: number;
			amount: number;
	  }
	| {
			/** Orbital Auction after the lander passes on an unclaimed space.
			 *  `playerId` is the lander (excluded from bidding); `currentBidderId`
			 *  is the actor to move, `activeBidders` are still in the auction
			 *  in seat order. The high bidder may not drop out. */
			type: "auction";
			playerId: PlayerId;
			index: number;
			openingBid: number;
			increment: number;
			currentBid: number;
			highBidderId: PlayerId | null;
			currentBidderId: PlayerId;
			activeBidders: PlayerId[];
	  };

export type LogKind =
	| "move"
	| "buy"
	| "pass"
	| "rent"
	| "upgrade"
	| "liquidate"
	| "bankruptcy"
	| "system"
	| "card"
	| "takeover"
	| "auction"
	| "trade";

export interface LogEntry {
	seq: number;
	playerId: PlayerId | null;
	kind: LogKind;
	message: string;
}

/** A direct asset trade proposal. Separate from `pendingAction`: a trade
 *  never blocks a pending decision, and a pending trade blocks roll/end-turn
 *  until the recipient accepts or declines. */
export interface TradeOffer {
	proposerId: PlayerId;
	recipientId: PlayerId;
	proposerCredits: number;
	recipientCredits: number;
	proposerIndices: number[];
	recipientIndices: number[];
	proposerThrusters: number;
	recipientThrusters: number;
}

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	lastRoll: [number, number] | null;
	hasRolled: boolean;
	decks: Record<DeckId, DeckState>;
	modifiers: SpeedModifiers;
	/** 1-based round; increments when the turn wraps back past player 0. */
	round: number;
	/** Kept cards by player (only Escape Thrusters). Kept cards are not discarded. */
	heldCards: Partial<Record<PlayerId, CardId[]>>;
	/** Single source of truth for ownership, build tier, and mortgage state. */
	ownership: Partial<Record<number, Ownership>>;
	pendingAction: PendingAction | null;
	/** Awaiting a human recipient's decision; AI recipients resolve synchronously. */
	pendingTrade: TradeOffer | null;
	winnerId: PlayerId | null;
	log: LogEntry[];
	/** Last log sequence number issued (entries are 1-based, monotonic). */
	logSeq: number;
}

export type SpaceKind = "corner" | "property" | "galaxy" | "card";

export type CornerKind = "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";
export type CardKind = "cosmic-anomaly" | "subspace";

export interface CornerSpace {
	kind: "corner";
	index: number;
	name: string;
	cornerKind: CornerKind;
	description: string;
}

/** rentTiers: [base, 1 outpost, 2 outposts, 3 outposts, starbase]. */
export interface PropertySpace {
	kind: "property";
	index: number;
	name: string;
	colorGroup: string;
	price: number;
	rentTiers: number[];
}

/** rentTiers indexed by (galaxies owned, un-mortgaged) - 1. */
export interface GalaxySpace {
	kind: "galaxy";
	index: number;
	name: string;
	price: number;
	rentTiers: number[];
}

export interface CardSpace {
	kind: "card";
	index: number;
	name: string;
	cardKind: CardKind;
}

export type Space = CornerSpace | PropertySpace | GalaxySpace | CardSpace;
