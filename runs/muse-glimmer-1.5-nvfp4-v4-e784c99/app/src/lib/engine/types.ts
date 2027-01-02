export const BOARD_SIZE = 28;
export const STARTING_CREDITS = 1500;
export const EARTH_GRANT = 200;
export const BLACK_HOLE_FUEL_COST = 50;
/** Match ends when the round counter wraps past this (Turn Limit modifier). */
export const TURN_LIMIT_ROUNDS = 20;

export type HullId = "vanguard" | "cassini" | "helios" | "aegis";

export type SectorGroup =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

export interface RentTiers {
	base: number;
	systemBonus: number;
	outposts: [number, number, number];
	starbase: number;
}

export interface SpaceBase {
	index: number;
	name: string;
}

export interface CornerSpace extends SpaceBase {
	kind: "corner";
	corner: "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";
}

export interface PropertySpace extends SpaceBase {
	kind: "property";
	group: SectorGroup;
	price: number;
	rentTiers: RentTiers;
}

export interface GalaxySpace extends SpaceBase {
	kind: "galaxy";
	price: number;
	rentTiers: RentTiers;
}

export interface CardSpace extends SpaceBase {
	kind: "card";
	deck: "anomaly" | "subspace";
}

export type Space = CornerSpace | PropertySpace | GalaxySpace | CardSpace;

export type Controller = "human" | "ai";

export type AiProfileId = "conservative" | "aggressive";

export interface Player {
	id: string;
	index: number;
	name: string;
	hull: HullId;
	color: string;
	position: number;
	credits: number;
	inBlackHole: boolean;
	blackHoleTurns: number;
	bankrupt: boolean;
	/** A kept Escape Thrusters card; consumed once to avoid a Black Hole trap. */
	hasEscapeThrusters: boolean;
	controller: Controller;
	aiProfile: AiProfileId | null;
}

/** Optional Fast-Pace Modifiers, all off by default (Setup screen). */
export interface SpeedModifiers {
	quickStart: boolean;
	turnLimit: boolean;
	hostileTakeover: boolean;
}

export interface PlayerConfig {
	name: string;
	hull: HullId;
	color: string;
	controller?: Controller;
	aiProfile?: AiProfileId | null;
}

export interface Ownership {
	ownerId: string;
	upgradeLevel: 0 | 1 | 2 | 3 | 4;
	mortgaged: boolean;
}

export type PendingAction =
	| { kind: "buy"; spaceIndex: number }
	| { kind: "upgrade"; spaceIndex: number }
	| {
			/** Orbital Auction for an unclaimed space. `currentBid` 0 = no bids yet.
			 *  `participants` are still-active bidders in cyclic order; rotation is
			 *  decoupled from `currentPlayerIndex` (the turn owner). */
			kind: "auction";
			spaceIndex: number;
			currentBid: number;
			highBidderId: string | null;
			currentBidderId: string;
			participants: string[];
	  }
	| { kind: "takeover"; spaceIndex: number; ownerId: string }
	/** creditorId null = card debt owed to the void (no transfer on payment). */
	| { kind: "liquidation"; spaceIndex: number; amount: number; creditorId: string | null };

export interface RentPayment {
	payerId: string;
	ownerId: string;
	amount: number;
	spaceIndex: number;
}

export interface LastMove {
	playerId: string;
	from: number;
	/** Positions visited by dice steps only (excludes the warp jump). */
	steps: number[];
	finalPosition: number;
	passedEarth: boolean;
	warpedFrom?: number;
	/** True when the player is trapped after this move. */
	trapped: boolean;
	/** True when a trapped player escaped with doubles on this move. */
	escaped?: boolean;
}

export type Phase =
	| "awaitingRoll"
	| "awaitingBuy"
	| "awaitingUpgrade"
	| "awaitingCard"
	| "awaitingAuction"
	| "awaitingTakeover"
	| "awaitingLiquidation"
	| "awaitingEndTurn"
	| "gameOver";

export type DeckId = "anomaly" | "subspace";

export type CardEffect =
	| { type: "collect"; amount: number }
	| { type: "pay"; amount: number }
	| { type: "payPerUpgradeLevel"; perLevel: number }
	| { type: "moveTo"; index: number }
	| { type: "moveForward"; steps: number }
	| { type: "sendToBlackHole" }
	| { type: "keepEscapeThrusters" };

export interface CardDef {
	id: string;
	deck: DeckId;
	title: string;
	dispatch: string;
	effect: CardEffect;
}

/** drawPile top is the last element; discardPile feeds the next reshuffle. */
export interface DeckState {
	drawPile: string[];
	discardPile: string[];
}

export interface LastCardDraw {
	deck: DeckId;
	cardId: string;
	playerId: string;
}

/** One direct trade proposal. Each asset kind is directed: X-from-proposer
 *  moves proposer -> recipient, X-from-recipient moves recipient -> proposer.
 *  Stored on GameState while awaiting the recipient's decision (not a phase). */
export interface TradeOffer {
	proposerId: string;
	recipientId: string;
	creditsFromProposer: number;
	creditsFromRecipient: number;
	spacesFromProposer: number[];
	spacesFromRecipient: number[];
	thrustersFromProposer: boolean;
	thrustersFromRecipient: boolean;
}

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	phase: Phase;
	lastRoll: readonly [number, number] | null;
	lastMove: LastMove | null;
	ownership: Record<number, Ownership>;
	pendingAction: PendingAction | null;
	pendingTrade: TradeOffer | null;
	winnerId: string | null;
	lastRent: RentPayment | null;
	modifiers: SpeedModifiers;
	/** 1-based round counter; wraps when the turn passes back to player 0. */
	round: number;
	decks: Record<DeckId, DeckState>;
	lastCardDraw: LastCardDraw | null;
}
