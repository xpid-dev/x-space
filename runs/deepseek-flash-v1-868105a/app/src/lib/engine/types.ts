/** Core domain types for the headless Space Monopoly engine. */

export type SpaceKind = "property" | "galaxy" | "card" | "corner";

export type PropertyGroup =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

export type CardDeck = "cosmic-anomaly" | "subspace-transmission";

export type CornerKind = "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";

export type PlayerColor = "cyan" | "magenta" | "amber" | "lime";

export type ShipIcon = "rocket" | "satellite" | "ufo" | "shuttle";

export type TurnPhase =
	| "awaiting-roll"
	| "awaiting-purchase"
	| "awaiting-takeover"
	| "awaiting-upgrade"
	| "awaiting-liquidation"
	| "awaiting-end";

/** Optional fast-pace rules selected before a match starts. */
export interface SpeedModifiers {
	quickStart: boolean;
	turnLimit: boolean;
	hostileTakeover: boolean;
}

export type GameStatus = "playing" | "finished";

export interface SpaceBase {
	/** Clockwise board index, 0–27. */
	readonly index: number;
	readonly name: string;
	/** Compact board-tile label used when the 8×8 grid is narrow. */
	readonly shortName?: string;
	readonly kind: SpaceKind;
	/** Zero-based row in the 8×8 board grid. */
	readonly row: number;
	/** Zero-based column in the 8×8 board grid. */
	readonly col: number;
	readonly description: string;
}

export interface PropertySpace extends SpaceBase {
	readonly kind: "property";
	readonly group: PropertyGroup;
	readonly price: number;
	/** Cost to build one Outpost. */
	readonly upgradeCost: number;
	/** [base, 1 Outpost, 2 Outposts, 3 Outposts, Starbase] */
	readonly rentTiers: readonly [number, number, number, number, number];
}

export interface GalaxySpace extends SpaceBase {
	readonly kind: "galaxy";
	readonly price: number;
	/** Rent by number of Galaxies owned by the same player: [1, 2, 3, 4]. */
	readonly rentTiers: readonly [number, number, number, number];
}

export interface CardSpace extends SpaceBase {
	readonly kind: "card";
	readonly deck: CardDeck;
}

export interface CornerSpace extends SpaceBase {
	readonly kind: "corner";
	readonly corner: CornerKind;
	/** Mission Grant awarded by Earth. */
	readonly reward?: number;
	/** Destination index for a wormhole. */
	readonly warpTo?: number;
}

export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

export type DiceRoll = readonly [number, number];

export interface Player {
	readonly id: number;
	readonly name: string;
	readonly color: PlayerColor;
	readonly icon: ShipIcon;
	credits: number;
	position: number;
	inBlackHole: boolean;
	/** Failed escape attempts since entering the Event Horizon. */
	blackHoleTurns: number;
	bankrupt: boolean;
	/** Keepable cards such as Escape Thrusters. */
	heldCards: string[];
}

export type GameLogKind =
	| "system"
	| "dice"
	| "move"
	| "grant"
	| "warp"
	| "black-hole"
	| "turn"
	| "purchase"
	| "rent"
	| "upgrade"
	| "mortgage"
	| "bankruptcy"
	| "card"
	| "takeover"
	| "victory";

export interface GameLogEntry {
	readonly id: number;
	readonly turn: number;
	readonly playerId: number | null;
	readonly kind: GameLogKind;
	readonly message: string;
}

/** Ownership record for a purchasable space (planet, moon, or galaxy). */
export interface PropertyOwnership {
	ownerId: number;
	/** 0–3 Outposts, 4 = Starbase. */
	upgrades: number;
	/** Mortgaged properties collect no rent until redeemed (not supported yet). */
	mortgaged: boolean;
}

/** Outstanding debt that must be settled through liquidation or bankruptcy. */
export interface PendingDebt {
	debtorId: number;
	/** null means the bank (or an event fee). */
	creditorId: number | null;
	amount: number;
	reason: string;
}

/** Draw/discard piles for one interstellar card deck. */
export interface DeckState {
	/** Card ids still available to draw, top of the deck at the end. */
	drawPile: string[];
	discardPile: string[];
	/** Decks are shuffled lazily the first time a card is drawn. */
	shuffled: boolean;
}

/** The card currently being presented to the table. */
export interface CardDraw {
	cardId: string;
	deck: CardDeck;
	playerId: number;
	/** Resolved outcome, e.g. "+100 CR" or "Pulled into the Black Hole". */
	summary: string;
	/** True when the card is retained in the player's cargo. */
	kept: boolean;
}

export interface GameState {
	players: Player[];
	/** Ownership keyed by board space index. */
	ownership: Record<number, PropertyOwnership>;
	pendingDebt: PendingDebt | null;
	winnerId: number | null;
	currentPlayerIndex: number;
	/** 1-based count of individual player turns taken. */
	turn: number;
	/** 1-based count of full table rotations. */
	round: number;
	phase: TurnPhase;
	status: GameStatus;
	lastRoll: DiceRoll | null;
	modifiers: SpeedModifiers;
	decks: Record<CardDeck, DeckState>;
	activeCardDraw: CardDraw | null;
	log: GameLogEntry[];
	nextLogId: number;
}
