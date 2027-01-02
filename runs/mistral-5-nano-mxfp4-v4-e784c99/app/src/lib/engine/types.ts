import type { AuctionEvent, AuctionResolution } from "./auction";
import type { TradeAsset, TradeEvent, TradeResolution } from "./trading";

export type { AuctionResolution } from "./auction";
export type { TradeAsset, TradeResolution } from "./trading";

export type SpaceIndex =
	| 0
	| 1
	| 2
	| 3
	| 4
	| 5
	| 6
	| 7
	| 8
	| 9
	| 10
	| 11
	| 12
	| 13
	| 14
	| 15
	| 16
	| 17
	| 18
	| 19
	| 20
	| 21
	| 22
	| 23
	| 24
	| 25
	| 26
	| 27;

export const PURCHASABLE_INDICES = [
	1, 2, 3, 5, 6, 8, 9, 10, 12, 13, 15, 16, 17, 19, 20, 22, 23, 24, 26, 27,
] as const;
export type PurchasableIndex = (typeof PURCHASABLE_INDICES)[number];
export type PlayerCount = 2 | 3 | 4;
export type HullClass = "vanguard" | "cassini" | "helios" | "aegis";
export type SectorId =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";
export type CardDeck = "anomaly" | "transmission";
export type CornerId = "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";
export type DiceValue = 1 | 2 | 3 | 4 | 5 | 6;
export type DiceRoll = readonly [DiceValue, DiceValue];
export type StructureTier = 0 | 1 | 2 | 3 | 4;

interface BaseSpace {
	index: SpaceIndex;
	name: string;
	accent: string;
	price: number;
}

export interface PropertySpace extends BaseSpace {
	kind: "property";
	group: SectorId;
	/** Base rent, three Outpost tiers, then Starbase. */
	rents: readonly [number, number, number, number, number];
}

export interface GalaxySpace extends BaseSpace {
	kind: "galaxy";
	/** Rent for owning one through four Galaxies. */
	rentByOwnership: readonly [number, number, number, number];
}

export interface CardSpace extends BaseSpace {
	kind: "card";
	deck: CardDeck;
}

export interface CornerSpace extends BaseSpace {
	kind: "corner";
	corner: CornerId;
}

export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

export type AiProfile = "conservative" | "aggressive";
export type SeatController = { type: "human" } | { type: "ai"; profile: AiProfile };

export interface PlayerSetup {
	name: string;
	hull: HullClass;
	livery: string;
	controller: SeatController;
}

/** Setup input remains compatible with pre-AI callers; launch materializes Human. */
export type PlayerSetupInput = Omit<PlayerSetup, "controller"> & {
	controller?: SeatController;
};

export interface SpeedModifiers {
	quickStart: boolean;
	turnLimit: boolean;
	hostileTakeover: boolean;
}

export interface GameSetup {
	players: readonly PlayerSetupInput[];
	modifiers: SpeedModifiers;
}

export interface Player extends Omit<PlayerSetup, "controller"> {
	controller: SeatController;
	id: number;
	credits: number;
	position: SpaceIndex;
	inBlackHole: boolean;
	blackHoleTurns: number;
	escapeThrusters: readonly string[];
	/** Kept for Milestone 1 fixtures; engine transitions keep it in sync with bankrupt. */
	active: boolean;
	bankrupt: boolean;
}

export type Holding =
	| { status: "unowned" }
	| {
			status: "owned";
			ownerId: number;
			kind: "property";
			tier: StructureTier;
			mortgaged: boolean;
	  }
	| {
			status: "owned";
			ownerId: number;
			kind: "galaxy";
			mortgaged: boolean;
	  };

export type Holdings = { readonly [K in PurchasableIndex]: Holding };

export interface PurchaseResolution {
	kind: "purchase";
	playerId: number;
	space: PurchasableIndex;
}
export interface UpgradeResolution {
	kind: "upgrade";
	playerId: number;
	space: PurchasableIndex;
}
export interface ManageResolution {
	kind: "manage";
	playerId: number;
	space: PurchasableIndex;
}
export interface LiquidationResolution {
	kind: "liquidation";
	debtorId: number;
	/** Null represents Mission Control for non-player fees. */
	creditorId: number | null;
	space: SpaceIndex;
	amount: number;
	reason: "rent" | "fee";
}
export type VictoryReason = "elimination" | "turn-limit";

export interface VictoryResolution {
	kind: "victory";
	winnerId: number;
	reason: VictoryReason;
}
export interface CardResolution {
	kind: "card";
	playerId: number;
	cardId: string;
	deck: CardDeck;
}
export interface TakeoverResolution {
	kind: "takeover";
	playerId: number;
	sellerId: number;
	space: PurchasableIndex;
	price: number;
}
export type Resolution =
	| PurchaseResolution
	| UpgradeResolution
	| ManageResolution
	| LiquidationResolution
	| VictoryResolution
	| CardResolution
	| TakeoverResolution
	| AuctionResolution
	| TradeResolution;
export type GamePhase =
	| "roll"
	| "end-turn"
	| "purchase"
	| "upgrade"
	| "manage"
	| "liquidation"
	| "victory"
	| "card"
	| "takeover"
	| "auction"
	| "trade";

export interface DeckPile {
	draw: readonly string[];
	discard: readonly string[];
}

export type CardEffect =
	| { type: "credit"; amount: number; perOutpost?: number }
	| { type: "fee"; amount: number; perOutpost?: number }
	| { type: "move"; target?: SpaceIndex; steps?: number }
	| { type: "keep" };

export interface Card {
	id: string;
	deck: CardDeck;
	name: string;
	summary: string;
	effect: CardEffect;
}

interface GameStateBase {
	players: Player[];
	currentPlayerIndex: number;
	holdings: Holdings;
	modifiers: SpeedModifiers;
	round: number;
	decks: Record<CardDeck, DeckPile>;
}

/** The phase and its payload are one discriminant; invalid combinations are not representable. */
export type GameState = GameStateBase &
	(
		| { phase: "roll" | "end-turn"; resolution: null }
		| { phase: "purchase"; resolution: PurchaseResolution }
		| { phase: "upgrade"; resolution: UpgradeResolution }
		| { phase: "manage"; resolution: ManageResolution }
		| { phase: "liquidation"; resolution: LiquidationResolution }
		| { phase: "victory"; resolution: VictoryResolution }
		| { phase: "card"; resolution: CardResolution }
		| { phase: "takeover"; resolution: TakeoverResolution }
		| { phase: "auction"; resolution: AuctionResolution }
		| { phase: "trade"; resolution: TradeResolution }
	);

export type MovementEvent =
	| { type: "earth-grant"; playerId: number; space: 0; amount: number }
	| {
			type: "wormhole-enter";
			playerId: number;
			from: 7 | 21;
			to: 7 | 21;
	  }
	| {
			type: "wormhole-warp";
			playerId: number;
			from: 7 | 21;
			to: 7 | 21;
	  }
	| { type: "black-hole-capture"; playerId: number; space: 14 }
	| {
			type: "black-hole-trapped";
			playerId: number;
			turns: number;
			reason: "non-double";
	  }
	| {
			type: "black-hole-escape";
			playerId: number;
			method: "doubles" | "fuel" | "thruster";
			position: SpaceIndex;
	  }
	| { type: "fuel-paid"; playerId: number; amount: number };

export type EconomyEvent =
	| {
			type: "debt-due";
			debtorId: number;
			creditorId: number | null;
			space: SpaceIndex;
			amount: number;
			reason: "rent" | "fee";
	  }
	| {
			type: "rent-paid";
			debtorId: number;
			creditorId: number;
			space: PurchasableIndex;
			amount: number;
	  }
	| { type: "property-purchased"; playerId: number; space: PurchasableIndex; price: number }
	| { type: "purchase-passed"; playerId: number; space: PurchasableIndex }
	| {
			type: "upgrade-built";
			playerId: number;
			space: PurchasableIndex;
			tier: StructureTier;
			cost: number;
	  }
	| { type: "landing-skipped"; playerId: number; space: PurchasableIndex }
	| {
			type: "structure-sold";
			playerId: number;
			space: PurchasableIndex;
			tier: StructureTier;
			refund: number;
	  }
	| { type: "asset-mortgaged"; playerId: number; space: PurchasableIndex; amount: number }
	| { type: "asset-refinanced"; playerId: number; space: PurchasableIndex; amount: number }
	| {
			type: "debt-paid";
			debtorId: number;
			creditorId: number | null;
			space: SpaceIndex;
			amount: number;
			reason: "rent" | "fee";
	  }
	| { type: "player-bankrupt"; playerId: number; creditorId: number | null; amount: number }
	| { type: "victory"; winnerId: number; reason: VictoryReason }
	| { type: "card-resolved"; playerId: number; cardId: string; deck: CardDeck }
	| { type: "card-awarded"; playerId: number; cardId: string; amount: number }
	| {
			type: "card-fee-paid";
			playerId: number;
			cardId: string;
			creditorId: number | null;
			amount: number;
	  }
	| { type: "card-kept"; playerId: number; cardId: string }
	| {
			type: "takeover-completed";
			playerId: number;
			sellerId: number;
			space: PurchasableIndex;
			price: number;
	  }
	| {
			type: "takeover-declined";
			playerId: number;
			sellerId: number;
			space: PurchasableIndex;
			price: number;
	  }
	| { type: "thruster-used"; playerId: number; cardId: string }
	| {
			type: "debt-cancelled";
			debtorId: number;
			creditorId: number | null;
			space: SpaceIndex;
			amount: number;
			reason: "rent" | "fee";
	  }
	| AuctionEvent
	| TradeEvent;

export interface GameActionResult {
	state: GameState;
	events: EconomyEvent[];
}

export type ResolutionAction =
	| { type: "purchase" }
	| { type: "pass" }
	| { type: "upgrade" }
	| { type: "skip" }
	| { type: "sell"; space: PurchasableIndex }
	| { type: "mortgage"; space: PurchasableIndex }
	| { type: "refinance"; space: PurchasableIndex }
	| { type: "pay-debt" }
	| { type: "bankrupt" }
	| { type: "card" }
	| { type: "takeover-accept" }
	| { type: "takeover-decline" }
	| { type: "thruster" }
	| { type: "auction-bid"; amount: number }
	| { type: "auction-drop" }
	| {
			type: "trade-offer";
			recipientId: number;
			give: readonly TradeAsset[];
			receive: readonly TradeAsset[];
	  }
	| { type: "trade-accept" }
	| { type: "trade-decline" };

export type AiAction =
	| ResolutionAction
	| { type: "roll" }
	| { type: "end-turn" }
	| { type: "pay-fuel" };

/** One normalized result for Human and AI execution; channels are never flattened. */
export interface ActionExecutionResult {
	state: GameState;
	/** Economy events to publish immediately, before any returned flight. */
	events: EconomyEvent[];
	/** Movement events for non-flight actions such as manual fuel escape. */
	movementEvents: MovementEvent[];
	flight: FlightResult | null;
	dice: DiceRoll | null;
}

export type MovementSegment =
	| {
			kind: "step";
			from: SpaceIndex;
			to: SpaceIndex;
			/** Movement events occur after this segment and before the next segment. */
			events: MovementEvent[];
	  }
	| {
			kind: "warp";
			from: 7 | 21;
			to: 7 | 21;
			events: MovementEvent[];
	  };

export interface FlightResult {
	state: GameState;
	playerId: number;
	segments: MovementSegment[];
	/** Flattened movement events in canonical order; segment.events is the replay seam. */
	events: MovementEvent[];
	/** Economy events are published only after the arrival beat. */
	economyEvents: EconomyEvent[];
}

export interface MovementResult extends FlightResult {
	dice: DiceRoll;
}

export interface CardActionResult extends GameActionResult {
	/** Card movement is replayed after the card dialog exits, without a dice roll. */
	flight: FlightResult | null;
}
