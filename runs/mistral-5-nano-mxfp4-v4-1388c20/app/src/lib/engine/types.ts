import type { AI_PROFILES, ASSET_TIERS, PLAYER_COLORS, PLAYER_COUNTS, PLAYER_ICONS } from "./rules";

export type PlayerCount = (typeof PLAYER_COUNTS)[number];
export type PlayerColor = (typeof PLAYER_COLORS)[number];
export type PlayerIcon = (typeof PLAYER_ICONS)[number];
export type Dice = readonly number[];
export type RandomSource = () => number;
export type SeatController = "human" | "ai";
export type AiProfile = (typeof AI_PROFILES)[number];

export const PROPERTY_GROUPS = [
	"inner-rock",
	"red-frontier",
	"asteroid-belt",
	"jovian-system",
	"ringed-sector",
	"ice-giants",
	"kuiper-edge",
	"home-orbit",
] as const;

export type PropertyGroup = (typeof PROPERTY_GROUPS)[number];
export type ColorGroup = PropertyGroup | "galaxy" | "anomaly" | "transmission";
export type CornerKind = "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";
export type CardKind = "cosmic-anomaly" | "subspace-transmission";
export type CardId =
	| "gravity-surge"
	| "solar-flare"
	| "hyperjump"
	| "asteroid-field"
	| "solar-wind"
	| "gravity-well"
	| "warp-current"
	| "event-horizon"
	| "navigation-uplink"
	| "debris-shield"
	| "ion-storm"
	| "singularity"
	| "slipstream"
	| "warp-gate"
	| "mining-dividend"
	| "escape-thrusters"
	| "hull-repair"
	| "research-grant"
	| "orbital-sale"
	| "fuel-rebate"
	| "system-uplink"
	| "deep-space-loan"
	| "communications-array"
	| "telemetry-survey"
	| "cargo-manifest"
	| "emergency-reserve"
	| "interstellar-royalty"
	| "data-dividend";
export type CardIcon =
	| "anomaly"
	| "transmission"
	| "escape"
	| "repair"
	| "credit"
	| "movement"
	| "black-hole"
	| "solar"
	| "jump"
	| "asteroid"
	| "wind"
	| "galaxy"
	| "warp"
	| "navigation"
	| "debris"
	| "ion"
	| "singularity"
	| "slipstream"
	| "gate"
	| "uplink"
	| "array"
	| "cargo"
	| "royalty"
	| "data";

export type CardEffect =
	| { readonly kind: "credits"; readonly amount: number }
	| { readonly kind: "per-outpost"; readonly amount: number }
	| { readonly kind: "per-galaxy"; readonly amount: number }
	| { readonly kind: "move"; readonly distance: number }
	| { readonly kind: "move-to"; readonly position: number }
	| { readonly kind: "trap" }
	| { readonly kind: "escape" };

export interface CardDefinition {
	readonly id: CardId;
	readonly kind: CardKind;
	readonly name: string;
	readonly icon: CardIcon;
	readonly effect: CardEffect;
	readonly keepable?: boolean;
}

export interface DeckState {
	readonly draw: readonly CardId[];
	readonly discard: readonly CardId[];
	readonly nextDrawId: number;
}

export interface Space {
	readonly index: number;
	readonly name: string;
	readonly shortName: string;
	readonly colorGroup: ColorGroup | null;
	readonly basePrice: number;
	readonly rentTiers: readonly number[];
}

export interface PropertySpace extends Space {
	readonly kind: "property";
	readonly group: PropertyGroup;
}

export interface GalaxySpace extends Space {
	readonly kind: "galaxy";
}

export interface CardSpace extends Space {
	readonly kind: "card";
	readonly cardType: CardKind;
	readonly mechanic: string;
}

export interface CornerSpace extends Space {
	readonly kind: "corner";
	readonly corner: CornerKind;
	readonly mechanic: string;
}

export type BoardSpace = PropertySpace | GalaxySpace | CardSpace | CornerSpace;
export type AssetTier = (typeof ASSET_TIERS)[number];

export interface AssetState {
	readonly spaceIndex: number;
	readonly ownerId: number | null;
	readonly tier: AssetTier;
	readonly mortgaged: boolean;
}

export interface PlayerIdentity {
	readonly name: string;
	readonly color: PlayerColor;
	readonly icon: PlayerIcon;
}

export interface PlayerSetup extends PlayerIdentity {
	readonly controller?: SeatController;
	readonly aiProfile?: AiProfile;
}

export type SeatSetup = PlayerIdentity &
	(
		| { readonly controller: "human"; readonly aiProfile?: undefined }
		| { readonly controller: "ai"; readonly aiProfile: AiProfile }
	);

export interface PlayerGameplay {
	readonly id: number;
	readonly credits: number;
	readonly position: number;
	readonly inBlackHole: boolean;
	readonly blackHoleTurns: number;
	readonly bankrupt: boolean;
	readonly heldCards: readonly CardId[];
}

export type Player = PlayerIdentity &
	PlayerGameplay &
	(
		| { readonly controller: "human"; readonly aiProfile?: undefined }
		| { readonly controller: "ai"; readonly aiProfile: AiProfile }
	);

export interface SpeedModifiers {
	readonly quickStart: boolean;
	readonly turnLimit: boolean;
	readonly hostileTakeover: boolean;
}

export interface GameOptions {
	readonly players?: readonly PlayerSetup[];
	readonly modifiers?: Partial<SpeedModifiers>;
	readonly random?: RandomSource;
}

export type CardDebtMutation =
	| {
			readonly kind: "sell";
			readonly spaceIndex: number;
			readonly fromTier: AssetTier;
			readonly toTier: AssetTier;
			readonly proceeds: number;
	  }
	| {
			readonly kind: "mortgage";
			readonly spaceIndex: number;
			readonly proceeds: number;
	  };

export interface CardDebtProvenance {
	readonly fee: number;
	readonly sourceAssets: readonly AssetState[];
	readonly mutations?: readonly CardDebtMutation[];
}

export type DebtContinuation =
	| { readonly kind: "end-turn" }
	| { readonly kind: "upgrade"; readonly targetTier: AssetTier }
	| {
			readonly kind: "card";
			readonly cardId: CardId;
			readonly drawId: number;
			readonly fee: number;
			readonly basis: number;
			readonly sourceAssets: readonly AssetState[];
			readonly originalFee: number;
			readonly originalSourceAssets: readonly AssetState[];
			readonly provenanceHash?: string;
	  };

export interface TradeSide {
	readonly credits: number;
	readonly spaceIndexes: readonly number[];
	readonly escapeThrusters: number;
}

export interface TradeOffer {
	readonly proposerId: number;
	readonly recipientId: number;
	readonly proposerSide: TradeSide;
	readonly recipientSide: TradeSide;
}

export type TurnPhase =
	| { readonly status: "awaiting-roll" }
	| {
			readonly status: "auction";
			readonly dice: Dice;
			readonly spaceIndex: number;
			readonly bidders: readonly number[];
			readonly dropped: readonly number[];
			readonly bidderId: number | null;
			readonly highestBid: number;
			readonly actorId: number;
	  }
	| { readonly status: "trade"; readonly offer: TradeOffer }
	| {
			readonly status: "awaiting-end";
			readonly dice: Dice;
			readonly outcome: "moved" | "auto-pay-failed";
	  }
	| { readonly status: "black-hole-payment"; readonly dice: Dice }
	| {
			readonly status: "purchase";
			readonly dice: Dice;
			readonly spaceIndex: number;
	  }
	| {
			readonly status: "upgrade";
			readonly dice: Dice;
			readonly spaceIndex: number;
			readonly targetTier: AssetTier;
	  }
	| {
			readonly status: "card";
			readonly dice: Dice;
			readonly spaceIndex: number;
			readonly cardId: CardId;
			readonly drawId: number;
	  }
	| {
			readonly status: "takeover";
			readonly dice: Dice;
			readonly spaceIndex: number;
			readonly sellerId: number;
			readonly price: number;
	  }
	| {
			readonly status: "liquidation";
			readonly dice: Dice;
			readonly spaceIndex: number;
			readonly debt: number;
			readonly creditorId: number | null;
			readonly continuation: DebtContinuation;
			readonly mutated?: boolean;
	  }
	| {
			readonly status: "victory";
			readonly winnerId: number;
			readonly reason?: "elimination" | "turn-limit";
	  };

export interface GameState {
	readonly players: readonly Player[];
	readonly currentPlayerIndex: number;
	readonly phase: TurnPhase;
	readonly assets: readonly AssetState[];
	readonly decks: Record<CardKind, DeckState>;
	readonly modifiers: SpeedModifiers;
	readonly round: number;
	readonly cardDebtProvenance?: CardDebtProvenance;
}
