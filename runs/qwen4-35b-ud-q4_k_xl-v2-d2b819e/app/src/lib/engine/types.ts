/**
 * Core domain types for Space Monopoly.
 *
 * Everything in `src/lib/engine/` is pure TypeScript: no Svelte imports, no
 * DOM access. The view layer animates toward states produced here.
 */

/** Identifies the eight property color pairs on the board. */
export type PropertyGroupId =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

/** Corner spaces double as special mechanics (GO, wormholes, the Black Hole). */
export type CornerKind = "earth" | "wormhole-alpha" | "wormhole-beta" | "black-hole";

/** Which card deck a Subspace-style card space draws from. */
export type CardDeck = "cosmic-anomaly" | "subspace-transmission";

/**
 * A card effect — a discriminated union applied purely by the engine when
 * the player acknowledges the drawn card. Movement effects settle through
 * the same landing rules as dice movement (Earth grant when passing forward,
 * buy/rent/upgrade prompts, Black Hole capture), but never chain wormholes.
 */
export type CardEffect =
	/** Collect a flat credit amount from the Bank. */
	| { readonly kind: "collect"; readonly amount: number }
	/** Pay a flat amount to the Bank (liquidation if unaffordable). */
	| { readonly kind: "pay"; readonly amount: number }
	/** Pay `amount` CR per Outpost owned; a Starbase counts as 3 Outposts. */
	| { readonly kind: "pay-per-outpost"; readonly amount: number }
	/** Pay `amount` CR to every rival captain (Bank seizes a shortfall). */
	| { readonly kind: "pay-each-rival"; readonly amount: number }
	/** Collect `amount` CR for each Warp Gate (Galaxy) controlled. */
	| { readonly kind: "collect-per-galaxy"; readonly amount: number }
	/** Collect `amount` CR for each Outpost owned (Starbase counts as 3). */
	| { readonly kind: "collect-per-outpost"; readonly amount: number }
	/** Move forward to a specific board space (Earth grant if it crosses 0). */
	| { readonly kind: "advance-to"; readonly space: number }
	/** Advance a number of spaces clockwise (Earth grant when passing 0). */
	| { readonly kind: "advance"; readonly spaces: number }
	/** Fall back a number of spaces; passing Earth backwards pays nothing. */
	| { readonly kind: "retreat"; readonly spaces: number }
	/** Get pulled straight into the Black Hole and captured. */
	| { readonly kind: "black-hole" }
	/** Keep this card until played (Escape Thrusters: free Black Hole exit). */
	| { readonly kind: "keep" };

/** One card in a deck table. `id` indexes the deck; `key` is globally unique. */
export interface CardDef {
	/** Index into the owning deck's table (piles store ids). */
	readonly id: number;
	/** Globally unique slug — held cards are tracked by key. */
	readonly key: string;
	readonly name: string;
	/** Short flavor line shown on the draw dialog. */
	readonly flavor: string;
	/** Lucide icon name — a presentation hint interpreted by the view layer. */
	readonly icon: string;
	readonly effect: CardEffect;
}

/**
 * One deck's live state: card ids awaiting a draw and ids already resolved.
 * Serializable plain numbers so `GameState` survives JSON round-trips.
 */
export interface DeckState {
	readonly draw: readonly number[];
	readonly discard: readonly number[];
}

/** Both decks' state, keyed by deck id. */
export type Decks = Readonly<Record<CardDeck, DeckState>>;

/** Base shape shared by every space on the 28-space board. */
export interface SpaceBase {
	/** Board index 0–27, clockwise from Earth. */
	readonly index: number;
	readonly name: string;
	/** Row in the 8×8 grid, 0 = top. */
	readonly row: number;
	/** Column in the 8×8 grid, 0 = left. */
	readonly col: number;
}

export interface PropertySpace extends SpaceBase {
	readonly kind: "property";
	readonly group: PropertyGroupId;
	/** Purchase price in credits (economy lands in Milestone 2). */
	readonly price: number;
	/**
	 * Rent ladder: [base, 1 outpost, 2 outposts, 3 outposts, starbase].
	 * Populated now so Milestone 2 never has to touch board data.
	 */
	readonly rentTiers: readonly [number, number, number, number, number];
}

export interface GalaxySpace extends SpaceBase {
	readonly kind: "galaxy";
	/** Purchase price in credits (Warp Gates trade at a flat rate). */
	readonly price: number;
}

export interface CardSpace extends SpaceBase {
	readonly kind: "card";
	readonly deck: CardDeck;
}

export interface CornerSpace extends SpaceBase {
	readonly kind: "earth" | "wormhole" | "black-hole";
	readonly corner: CornerKind;
}

/** Discriminated union of every space variant. */
export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

/** The four ship color slots available on the setup screen. */
export type ShipColorId = "cyan" | "magenta" | "amber" | "lime";

/** Ship silhouette options pickable on the setup screen (view maps to icons). */
export type ShipIconId = "rocket" | "satellite" | "orbit" | "radar" | "telescope" | "ghost";

/** One configured captain, handed to `createGame` from the Setup screen. */
export interface ShipSetup {
	readonly name: string;
	readonly shipColor: ShipColorId;
	readonly shipIcon: ShipIconId;
}

/**
 * Optional Fast-Pace Modifiers, all OFF by default. The engine never flips
 * them on silently — only explicit setup choices enable them.
 */
export interface SpeedModifiers {
	/** Deal 2 random unowned planets to each player at launch. */
	readonly quickStart: boolean;
	/** End the match after 20 rounds; highest net worth wins. */
	readonly turnLimit: boolean;
	/** Landing on a rival's unbuilt, unmortgaged planet offers a 2× buyout. */
	readonly hostileTakeover: boolean;
}

export interface Player {
	readonly id: number;
	readonly name: string;
	readonly shipColor: ShipColorId;
	readonly shipIcon: ShipIconId;
	/** Current space index 0–27. */
	readonly position: number;
	readonly credits: number;
	readonly inBlackHole: boolean;
	/** Consecutive trapped turns; auto fuel-purge fires on the third. */
	readonly blackHoleTurns: number;
	/** Eliminated after an unpayable debt; skipped in turn order. */
	readonly bankrupt: boolean;
	/** Keys of keepable cards held (e.g. Escape Thrusters); serializable. */
	readonly keptCards: readonly string[];
}

/**
 * Who owns what, space by space (indexed 0–27; unused entries stay inert).
 * Owned spaces are planets/moons and Galaxies — the two purchasable kinds.
 */
export interface Ownership {
	/** Space index → owning player id; `null` = unowned. */
	readonly owner: readonly (number | null)[];
	/**
	 * Space index → building level: 0 = bare, 1–3 = Outposts, 4 = Starbase.
	 * Only planets/moons carry buildings; Galaxies stay bare.
	 */
	readonly buildings: readonly number[];
	/** Space index → mortgaged: collects no rent and hosts no buildings. */
	readonly mortgaged: readonly boolean[];
}

/**
 * A decision the active player must resolve before the turn can end.
 * Set by the engine when a landing demands action; cleared by the matching
 * resolver (`resolveBuy`, `resolveUpgrade`, liquidation actions).
 */
export type PendingAction =
	/** Unowned Planet/Moon/Galaxy — Buy or Pass. */
	| { readonly kind: "buy"; readonly space: number; readonly price: number }
	/** Own Planet/Moon with buildable headroom — Outposts/Starbase or Done. */
	| { readonly kind: "upgrade"; readonly space: number }
	/**
	 * Card drawn on a card space. The card is already off the draw pile; its
	 * effect applies (in the engine) when the player acknowledges the dialog.
	 */
	| { readonly kind: "card"; readonly deck: CardDeck; readonly card: CardDef }
	/**
	 * Hostile Takeover: seize a rival's unbuilt, unmortgaged planet for 2×
	 * list price — or decline and pay its rent instead.
	 */
	| { readonly kind: "takeover"; readonly space: number; readonly price: number }
	/** Debt the active player cannot cover — liquidate, pay, or go bankrupt. */
	| {
			readonly kind: "liquidate";
			readonly debt: number;
			/** Creditor player id, or `null` when the debt is owed to the Bank. */
			readonly creditor: number | null;
			/** Why the debt exists: unpaid rent or an unaffordable card fee. */
			readonly reason: "rent" | "card";
	  };

/** What the landing space demanded, for view-layer staging (rent floats etc). */
export interface LandingOutcome {
	readonly kind: "buy" | "upgrade" | "rent" | "none" | "card" | "takeover";
	/** Space the ship settled on. */
	readonly space: number;
	/** Rent transferred on this landing (kind `"rent"`). */
	readonly amount?: number;
	/** Rent creditor player id (kind `"rent"`). */
	readonly creditor?: number;
}

export interface DiceResult {
	readonly a: number;
	readonly b: number;
	readonly total: number;
	readonly doubles: boolean;
}

/** How (or whether) the active player escaped the Black Hole this turn. */
export type BlackHoleEscape = "doubles" | "fuel" | "auto-fuel";

/**
 * Everything the view layer needs to animate one settled engine transition.
 * The engine never waits on animation — this is a pure description of what
 * just happened.
 */
export interface MoveSummary {
	/** Monotonic id; the UI keys movement animations off this. */
	readonly seq: number;
	readonly playerIndex: number;
	/** Dice that drove the move — absent on card-driven legs (no new roll). */
	readonly dice?: DiceResult;
	/** Space the ship occupied before the roll. */
	readonly from: number;
	/** Final settled space after all warps and traps. */
	readonly to: number;
	/** Spaces stepped through, in order, ending at the pre-warp landing. */
	readonly path: readonly number[];
	/** Set when the landing space warped the ship (7↔21). */
	readonly warp: { readonly from: number; readonly to: number } | null;
	/** True when the ship passed or landed on Earth this turn (grant paid). */
	readonly passedEarth: boolean;
	/** True when the ship landed in the Black Hole and was captured. */
	readonly trapped: boolean;
	readonly escaped: BlackHoleEscape | null;
	/** Net credit change this turn (grant, fuel burn, and rent combined). */
	readonly creditsDelta: number;
	/** What the settled landing space demanded of the player. */
	readonly landing: LandingOutcome;
}

export type LogKind =
	| "system"
	| "roll"
	| "payout"
	| "warp"
	| "blackhole"
	| "fuel"
	| "buy"
	| "rent"
	| "build"
	| "debt"
	| "card"
	| "takeover"
	| "victory";

export interface LogEntry {
	readonly id: number;
	readonly turn: number;
	readonly kind: LogKind;
	readonly message: string;
}

/**
 * `roll` — awaiting the dice (and optional fuel payment); `end-turn` — settled
 * (a `pending` decision may still demand resolution); `victory` — the match
 * is decided and only the Victory modal remains.
 */
export type GamePhase = "roll" | "end-turn" | "victory";

export interface GameState {
	readonly players: readonly Player[];
	readonly currentPlayerIndex: number;
	readonly phase: GamePhase;
	/** Full rounds played; increments when play wraps to player 0. */
	readonly turn: number;
	readonly lastRoll: DiceResult | null;
	readonly lastMove: MoveSummary | null;
	/** Purchasable-space ownership, building levels, and mortgage flags. */
	readonly ownership: Ownership;
	/** Optional Fast-Pace Modifiers chosen on the Setup screen. */
	readonly modifiers: SpeedModifiers;
	/** Live draw/discard piles for both interstellar card decks. */
	readonly decks: Decks;
	/** Decision the active player must resolve before ending the turn. */
	readonly pending: PendingAction | null;
	/** Winning player id once the match is decided; otherwise `null`. */
	readonly winner: number | null;
	/** How the match ended — elimination or a Turn-Limit net-worth verdict. */
	readonly victoryBy: "elimination" | "net-worth" | null;
	readonly log: readonly LogEntry[];
	/** Serializable mulberry32 PRNG state — dice are deterministic per seed. */
	readonly rngState: number;
	/** Next log id; also feeds MoveSummary.seq. */
	readonly logSeq: number;
}
