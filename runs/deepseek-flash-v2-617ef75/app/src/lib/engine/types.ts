export type PropertyGroupId =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

export type CardDeckId = "cosmic-anomaly" | "subspace-transmission";

export type CardId =
	| "cosmic-gravity-surge"
	| "cosmic-solar-flare"
	| "cosmic-hyperjump"
	| "cosmic-ion-storm"
	| "cosmic-quantum-rift"
	| "cosmic-meteor-shower"
	| "cosmic-plasma-windfall"
	| "cosmic-galaxy-toll"
	| "cosmic-hull-breach"
	| "cosmic-solar-bounty"
	| "cosmic-rogue-beacon"
	| "cosmic-em-pulse"
	| "cosmic-blackout"
	| "cosmic-supernova"
	| "subspace-mining-dividend"
	| "subspace-thrusters-a"
	| "subspace-hull-repair"
	| "subspace-research-grant"
	| "subspace-shipping-manifest"
	| "subspace-docking-fees"
	| "subspace-fuel-subsidy"
	| "subspace-thrusters-b"
	| "subspace-docking-fee"
	| "subspace-trade-windfall"
	| "subspace-salvage-rights"
	| "subspace-quantum-bond"
	| "subspace-relay-levy"
	| "subspace-relay-beacon";

export type CardIconKey =
	| "black-hole"
	| "sun"
	| "rocket"
	| "cloud-lightning"
	| "orbit"
	| "meteor"
	| "sparkles"
	| "star"
	| "wrench"
	| "radar"
	| "zap"
	| "radio"
	| "thruster"
	| "telescope"
	| "package"
	| "layers"
	| "fuel"
	| "coins"
	| "gauge"
	| "trending-up"
	| "signal"
	| "antenna";

export type CardTone = "cyan" | "amber" | "rose" | "violet" | "emerald";

export type ShipIconId = "rocket" | "satellite" | "telescope" | "orbit";

export const SHIP_ICON_IDS: readonly ShipIconId[] = ["rocket", "satellite", "telescope", "orbit"];

export type CornerType = "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";

export interface BaseSpace {
	readonly index: number;
	readonly name: string;
	readonly row: number;
	readonly col: number;
}

export interface PropertySpace extends BaseSpace {
	readonly kind: "property";
	readonly group: PropertyGroupId;
	readonly basePrice: number;
	readonly baseRent: number;
	/**
	 * Rent indexed by development tier:
	 * 0 = undeveloped, 1..3 = Outposts, 4 = Starbase.
	 * System Bonus (owning both properties in the group) doubles the active tier.
	 */
	readonly rentTiers: readonly [number, number, number, number, number];
	readonly upgradeCost: number;
}

export interface GalaxySpace extends BaseSpace {
	readonly kind: "galaxy";
	readonly basePrice: number;
	/** Rent indexed by total Galaxies owned by the owner, minus one (1..4 owned). */
	readonly rentByGalaxyCount: readonly [number, number, number, number];
}

export interface CardSpace extends BaseSpace {
	readonly kind: "card";
	readonly deck: CardDeckId;
}

export interface CornerSpace extends BaseSpace {
	readonly kind: "corner";
	readonly corner: CornerType;
	readonly grant?: number;
	readonly warpTarget?: number;
}

export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;
export type SpaceKind = Space["kind"];

export interface ColorGroup {
	readonly id: PropertyGroupId;
	readonly name: string;
	/** CSS color used for the neon group bar on board tiles. */
	readonly color: string;
	readonly glow: string;
	readonly spaceIndices: readonly [number, number];
}

export type DiceRoll = readonly [number, number];

export interface Player {
	readonly id: number;
	readonly name: string;
	/** Index into the four-ship color palette (0..3). */
	readonly colorIndex: number;
	readonly shipIcon: ShipIconId;
	readonly credits: number;
	readonly position: number;
	readonly inBlackHole: boolean;
	/** Failed escape attempts accumulated while trapped in the Event Horizon. */
	readonly blackHoleTurns: number;
	/** Keepable cards currently held in the pilot's cargo. */
	readonly keptCards: readonly CardId[];
	readonly bankrupt: boolean;
}

export type TurnPhase = "roll" | "end";

export type WarpKind = "alpha" | "beta";

/** Ownership and development record for an ownable board space (planet, moon, or galaxy). */
export interface Holding {
	readonly ownerId: number | null;
	/** 0 = undeveloped, 1..3 = Outposts, 4 = Starbase. Always 0 for galaxies. */
	readonly upgrades: number;
	readonly mortgaged: boolean;
}

/** Summary of the rent calculation triggered by landing on an opponent's holding. */
export interface RentCharge {
	readonly spaceIndex: number;
	readonly ownerId: number;
	readonly amount: number;
	/** False when the payer could not cover the rent and entered debt settlement. */
	readonly paid: boolean;
	readonly systemBonus: boolean;
	readonly galaxyCount: number | null;
	readonly skippedMortgaged: boolean;
	/** Relay Escalation rent multiplier active at the moment of landing. */
	readonly escalationMultiplier: number;
}

export interface PendingBuy {
	readonly kind: "buy";
	readonly playerId: number;
	readonly spaceIndex: number;
	readonly price: number;
}

export interface PendingUpgrade {
	readonly kind: "upgrade";
	readonly playerId: number;
	readonly spaceIndex: number;
	readonly currentTier: number;
	readonly nextTier: number;
	readonly cost: number;
}

export interface PendingDebt {
	readonly kind: "debt";
	readonly playerId: number;
	/** Player receiving the payment, or null when the debt is owed to the relay bank. */
	readonly creditorId: number | null;
	readonly amount: number;
	readonly reason: "rent" | "fee";
	readonly spaceIndex: number | null;
}

export interface PendingTakeover {
	readonly kind: "takeover";
	readonly playerId: number;
	readonly spaceIndex: number;
	readonly ownerId: number;
	/** Price is 2× the planet's base price. */
	readonly price: number;
}

export type PendingAction = PendingBuy | PendingUpgrade | PendingDebt | PendingTakeover;

export interface DeckState {
	/** Draw pile. The next card to draw is at index 0. */
	readonly draw: readonly CardId[];
	/** Used cards waiting to be reshuffled when the draw pile empties. */
	readonly discard: readonly CardId[];
}

export interface CardDecks {
	readonly "cosmic-anomaly": DeckState;
	readonly "subspace-transmission": DeckState;
}

export interface GameModifiers {
	/** Deal 2 random unowned planet/moon properties to each pilot at game start. */
	readonly quickStart: boolean;
	/** End the match after 20 rounds; highest net worth wins. */
	readonly turnLimit: boolean;
	/** Landing on an opponent's un-upgraded planet offers a 2× base-price buyout. */
	readonly hostileTakeover: boolean;
}

export type VictoryReason = "elimination" | "turn-limit";

export interface PlayerSetup {
	readonly name: string;
	readonly colorIndex: number;
	readonly shipIcon: ShipIconId;
}

export interface CardMovement {
	readonly from: number;
	readonly to: number;
	/** Spaces traversed after the card is drawn, excluding the starting card space. */
	readonly path: readonly number[];
	readonly mode: "advance" | "teleport";
}

/** Snapshot of a drawn card and the effect it applied, retained until dismissed. */
export interface CardDraw {
	readonly serial: number;
	readonly playerId: number;
	readonly deck: CardDeckId;
	readonly cardId: CardId;
	/** Informational text describing everything the card changed. */
	readonly outcome: string;
	/** Net credit change for the drawing pilot caused by this card and any landing it triggers. */
	readonly creditsDelta: number;
	readonly kept: boolean;
	readonly reshuffled: boolean;
	/** Cards still in the draw pile after drawing (before any reshuffle). */
	readonly deckRemaining: number;
	readonly movement: CardMovement | null;
}

/**
 * View-friendly summary of the most recent engine move. The engine settles the
 * player's position immediately; the view uses `path` to animate a token along
 * the board without mutating game state.
 */
export interface MoveSummary {
	readonly serial: number;
	readonly playerIndex: number;
	readonly from: number;
	readonly to: number;
	readonly dice: DiceRoll;
	readonly total: number;
	/** Spaces stepped through in order, including intermediate tiles and the final destination. */
	readonly path: readonly number[];
	readonly warp: WarpKind | null;
	readonly earthGrant: number;
	readonly enteredBlackHole: boolean;
	readonly escaped: boolean;
	readonly stayedTrapped: boolean;
	readonly fuelPaid: number;
	readonly autoFuel: boolean;
	/** Rent resolved on landing (including a debt obligation), or null. */
	readonly rent: RentCharge | null;
}

export interface GameState {
	readonly players: readonly Player[];
	/** Ownership holdings indexed by board space; non-ownable spaces stay empty. */
	readonly holdings: readonly Holding[];
	readonly currentPlayerIndex: number;
	readonly turnPhase: TurnPhase;
	readonly round: number;
	readonly lastRoll: DiceRoll | null;
	readonly lastMove: MoveSummary | null;
	readonly moveCounter: number;
	/** Purchase, upgrade, or debt decision that must be resolved before ending the turn. */
	readonly pending: PendingAction | null;
	/** Set once only one non-bankrupt player remains or the turn limit expires. */
	readonly winnerId: number | null;
	readonly victoryReason: VictoryReason | null;
	readonly modifiers: GameModifiers;
	readonly decks: CardDecks;
	/** Latest drawn card awaiting dismissal before the turn can continue. */
	readonly pendingCard: CardDraw | null;
	readonly cardCounter: number;
}
