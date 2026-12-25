export type ColorGroup =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

export type CardDeck = "cosmic-anomaly" | "subspace-transmission";

export type CardId = string;

export type ShipColor = "sky" | "rose" | "amber" | "emerald";

export type ShipIcon = "rocket" | "satellite" | "star" | "orbit";

export type SeatController = "human" | "ai";

export type AiProfile = "conservative" | "aggressive";

export interface PlayerSetup {
	name: string;
	color: ShipColor;
	icon: ShipIcon;
	controller: SeatController;
	aiProfile: AiProfile | null;
}

export interface GameModifiers {
	quickStart: boolean;
	turnLimit: boolean;
	hostileTakeover: boolean;
}

export interface DeckState {
	drawPile: readonly CardId[];
	discardPile: readonly CardId[];
}

export interface PendingCard {
	cardId: CardId;
	playerId: number;
	deck: CardDeck;
}

export type CornerKind = "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";

interface BaseSpace {
	/** Stable slug used by tests and future persistence migrations. */
	id: string;
	/** Canonical clockwise ring position, 0–27. Geometry is a view-layer concern. */
	index: number;
	name: string;
}

export interface PropertySpace extends BaseSpace {
	kind: "property";
	colorGroup: ColorGroup;
	price: number;
	/** Rent for [base, outpost 1, outpost 2, outpost 3, starbase]. */
	rentTiers: readonly [number, number, number, number, number];
}

export interface GalaxySpace extends BaseSpace {
	kind: "galaxy";
	price: number;
	/** Rent indexed by galaxy count − 1: [1 galaxy, 2, 3, 4]. */
	rentByGalaxyCount: readonly [number, number, number, number];
}

export interface CardSpace extends BaseSpace {
	kind: "card";
	deck: CardDeck;
}

export interface CornerSpace extends BaseSpace {
	kind: "corner";
	corner: CornerKind;
}

export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

export interface Player {
	id: number;
	name: string;
	credits: number;
	position: number;
	inBlackHole: boolean;
	/** Failed escape attempts so far on this stay in the Black Hole (0–2). */
	blackHoleTurns: number;
	active: boolean;
	/** True once the player has been eliminated by bankruptcy. */
	bankrupt: boolean;
	color: ShipColor;
	icon: ShipIcon;
	controller: SeatController;
	aiProfile: AiProfile | null;
	/** Escape Thruster card ids kept out of the deck cycle until spent. */
	heldThrusters: readonly CardId[];
}

export type DiceRoll = readonly [number, number];

/** 0 = bare owned property, 1–3 = Outposts, 4 = Starbase (properties only). */
export type UpgradeLevel = 0 | 1 | 2 | 3 | 4;

export interface Ownership {
	ownerId: number;
	level: UpgradeLevel;
	mortgaged: boolean;
}

export type DebtReason = "rent" | "fuel" | "card";

export interface PendingDebt {
	amount: number;
	creditorId: number | null;
	reason: DebtReason;
	/** Black Hole launch mode to resume once a fuel fee is settled. */
	escape?: BlackHoleEscape;
}

export interface PendingPrompt {
	spaceIndex: number;
	playerId: number;
}

export interface PendingAuction {
	spaceIndex: number;
	triggerPlayerId: number;
	/** Eligible bidders in turn order after the trigger player. */
	bidderIds: readonly number[];
	droppedIds: readonly number[];
	currentBidderId: number;
	highBidderId: number | null;
	/** 0 until the first bid is placed. */
	currentBid: number;
	minIncrement: number;
}

export interface TradeOffer {
	creditsFromProposer: number;
	creditsFromRecipient: number;
	spacesFromProposer: readonly number[];
	spacesFromRecipient: readonly number[];
	thrusterIdsFromProposer: readonly CardId[];
	thrusterIdsFromRecipient: readonly CardId[];
}

export type TradeResumePhase = "awaiting-roll" | "awaiting-end-turn";

export interface PendingTrade {
	proposerId: number;
	recipientId: number;
	offer: TradeOffer;
	resumePhase: TradeResumePhase;
}

export type GameEvent =
	| { type: "buy"; playerId: number; spaceIndex: number; price: number }
	| { type: "pass"; playerId: number; spaceIndex: number }
	| {
			type: "rent";
			payerId: number;
			ownerId: number;
			spaceIndex: number;
			amount: number;
			systemBonus: boolean;
			galaxyCount: number | null;
	  }
	| {
			type: "debt";
			playerId: number;
			amount: number;
			reason: DebtReason;
			creditorId: number | null;
	  }
	| { type: "upgrade"; playerId: number; spaceIndex: number; level: UpgradeLevel; cost: number }
	| {
			type: "sell-upgrade";
			playerId: number;
			spaceIndex: number;
			soldLevel: UpgradeLevel;
			amount: number;
	  }
	| { type: "mortgage"; playerId: number; spaceIndex: number; amount: number }
	| { type: "debt-settled"; playerId: number; amount: number; creditorId: number | null }
	| {
			type: "bankrupt";
			playerId: number;
			creditorId: number | null;
			transferred: number;
			winnerId: number | null;
	  }
	| {
			type: "card";
			playerId: number;
			cardId: CardId;
			deck: CardDeck;
			amount?: number;
			to?: number;
	  }
	| { type: "card-kept"; playerId: number; cardId: CardId; deck: CardDeck }
	| {
			type: "takeover";
			playerId: number;
			sellerId: number;
			spaceIndex: number;
			price: number;
	  }
	| { type: "auction-bid"; playerId: number; spaceIndex: number; amount: number }
	| { type: "auction-drop"; playerId: number; spaceIndex: number }
	| { type: "auction-win"; playerId: number; spaceIndex: number; price: number }
	| {
			type: "trade";
			proposerId: number;
			recipientId: number;
			creditsProposer: number;
			creditsRecipient: number;
			spacesProposer: number[];
			spacesRecipient: number[];
			thrustersProposer: CardId[];
			thrustersRecipient: CardId[];
	  }
	| { type: "trade-declined"; proposerId: number; recipientId: number }
	| { type: "time-limit"; winnerId: number; round: number };

export type GamePhase =
	| "awaiting-roll"
	| "awaiting-end-turn"
	| "black-hole-choice"
	| "buy-decision"
	| "upgrade-decision"
	| "liquidation"
	| "card-draw"
	| "takeover-decision"
	| "auction"
	| "trade-review"
	| "game-over";

export type BlackHoleAction = "pay" | "stay" | "thruster";

export type BlackHoleEscape = "doubles" | "fuel" | "auto-fuel" | "thruster";

export type VictoryReason = "elimination" | "turn-limit";

export interface WarpResult {
	from: 7 | 21;
	to: 21 | 7;
}

export interface MoveResult {
	playerId: number;
	/** Starting space before any steps. */
	from: number;
	/** Final settled space after any wormhole warp. */
	to: number;
	/** Pre-warp spaces visited in order, excluding `from` and including the raw landing. */
	steps: readonly number[];
	warp?: WarpResult;
	/** Number of +200 Earth Mission Grants paid out by this move. */
	earthGrants: number;
	/** True when the raw landing space was the Black Hole. */
	trappedByBlackHole: boolean;
	/** Present when the move was a Black Hole escape. */
	escapedBlackHole?: BlackHoleEscape;
}

export interface GameState {
	players: readonly Player[];
	currentPlayerIndex: number;
	phase: GamePhase;
	lastRoll: DiceRoll | null;
	pendingRoll: DiceRoll | null;
	lastMove: MoveResult | null;
	/** Ownership keyed by space index; `null` for unowned/special spaces. */
	ownership: readonly (Ownership | null)[];
	debt: PendingDebt | null;
	pendingPrompt: PendingPrompt | null;
	pendingAuction: PendingAuction | null;
	pendingTrade: PendingTrade | null;
	winnerId: number | null;
	victoryReason: VictoryReason | null;
	modifiers: GameModifiers;
	round: number;
	decks: Record<CardDeck, DeckState>;
	pendingCard: PendingCard | null;
	lastCard: PendingCard | null;
	lastEvent: GameEvent | null;
}
