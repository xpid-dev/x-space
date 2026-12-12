/**
 * Core domain types for the Space Monopoly engine.
 *
 * Everything in `src/lib/engine` is pure TypeScript: no Svelte imports, no DOM
 * APIs, no `window`/`localStorage` access. The engine can be driven headlessly
 * from Vitest, from Node scripts, or from the browser UI.
 *
 * `GameState` is the only shape that gets serialised, so every field in it is
 * plain data (arrays, strings, numbers) — never a `Map`, `Set` or function.
 */

/** Supported hotseat crew sizes. */
export type PlayerCount = 2 | 3 | 4;

/**
 * Ship paint jobs. The UI maps these ids onto fixed cockpit hues, and each
 * `ShipClass` silhouette is drawn *on top* of its crew's paint job, so two
 * crews can never be confused at a glance even in the same hue.
 */
export type ShipHue = "ion" | "plasma" | "ember" | "quartz";

/** Ship classes: the hull silhouette painted inside a crew's paint job. */
export type ShipClass = "dart" | "wraith" | "sentinel" | "rogue";

/** Where a ship is: `'orbit'` means it is travelling between two spaces. */
export type PlayerZone = "orbit" | "station";

/**
 * Turn structure. A turn runs `awaiting-roll` → (one roll) → `turn-resolved`
 * → `endTurn`. `TurnState` is the name used in the engineering standards.
 */
export type TurnState = "awaiting-roll" | "turn-resolved";

/** Source of randomness. `roll()` returns a float in `[0, 1)`. */
export type Rng = () => number;

/** Two dice. `faces` lets the UI map a face onto a pip layout. */
export interface DiceRoll {
	readonly die1: number;
	readonly die2: number;
	readonly faces: number;
}

/** One resolved flight (see `moveShip` in `board.ts`). */
export interface Movement {
	/** Space index the ship lifted from. */
	readonly start: number;
	/** Space index the ship stands on after the roll and any warp. */
	readonly position: number;
	/** True when the ship was flown counter-clockwise (`steps < 0`). */
	readonly backwards: boolean;
	/** How many spaces it was flown, before any 14-space warp leg. */
	readonly stride: number;
	/** Space index a warp gate fired from (`7` or `21`). */
	readonly warpFrom: number | null;
	/** Space index the warp gate delivered the ship to. */
	readonly warpTo: number | null;
	/** True when the flight crossed Earth's line of longitude. */
	readonly wrapped: boolean;
	/** Mission Grant credits awarded during this flight (0 or the grant). */
	readonly grant: number;
	/** Every space index visited, in order, warps included. */
	readonly hop: readonly number[];
}

/**
 * How much a crew has parked on a space. `outpost2`/`outpost3` are the 2- and
 * 3-outpost tiers, `starbase` is the pair-unlocked tier 4.
 */
export type BuildTier = "bare" | "outpost" | "outpost2" | "outpost3" | "starbase";

/** Which of the two draw piles a card belongs to (and where it is drawn). */
export type DeckId = "anomaly" | "transmission";

/**
 * One draw pile. `draw` is the stack cards are taken from (first entry = next
 * card); once it runs dry, everything in `discard` is shuffled back into it,
 * which is what stops a card being drawn twice before the pile recycles.
 */
export interface Deck {
	readonly id: DeckId;
	readonly draw: readonly string[];
	readonly discard: readonly string[];
}

/**
 * What a card does. Money effects name an amount, movement effects name a
 * distance, and both are resolved through the canonical money and flight helpers
 * in `economy.ts` / `board.ts` rather than re-derived inside the deck.
 */
export type CardEffect =
	| { readonly kind: "grant"; readonly credits: number }
	| { readonly kind: "fine"; readonly credits: number }
	| { readonly kind: "scatter"; readonly credits: number }
	| { readonly kind: "gather"; readonly credits: number }
	| { readonly kind: "outpostTax"; readonly credits: number }
	| { readonly kind: "outpostDividend"; readonly credits: number }
	| { readonly kind: "advance"; readonly steps: number }
	| { readonly kind: "retreat"; readonly steps: number }
	| { readonly kind: "jump"; readonly index: number }
	| { readonly kind: "blackHole" }
	| { readonly kind: "thrusters" };

/** One card in one of the two draw piles. */
export interface Card {
	readonly id: string;
	readonly name: string;
	readonly deck: DeckId;
	/** What the card does, in one line, for the Dialog and the event feed. */
	readonly brief: string;
	readonly effects: readonly CardEffect[];
	/** A kept card is held in hand (Escape Thrusters) instead of discarded. */
	readonly keepable?: boolean;
}

/** A card that has been drawn, with everything the UI needs to show it. */
export interface DrawnCard {
	readonly id: string;
	readonly name: string;
	readonly deck: DeckId;
	/** Plain-language summary of the effects that were just applied. */
	readonly text: string;
	/** Crew that drew it, or `''` when nothing happened (an empty pile). */
	readonly playerId: string;
	/** Turn the card was drawn on; `0` before the first roll. */
	readonly turn: number;
}

/**
 * What one crew owns on one space, and what is built on it. Rent is never owed
 * on a mortgaged space, which is why a mortgage only refunds half the price.
 */
export interface Holding {
	readonly index: number;
	/** Ship id of the owner (`''` once a space is back in open orbit). */
	readonly ownerId: string;
	/** 0-3 Outposts, then 1 Starbase (`builds: 4`, `tier: 'starbase'`). */
	readonly builds: number;
	readonly tier: BuildTier;
	readonly mortgaged: boolean;
}

/** One sellable line on the liquidation desk. */
export interface LiquidationOption {
	/** Stable key the UI sends back when the crew picks this line. */
	readonly id: string;
	/** Space index the line sells or mortgages. */
	readonly index: number;
	readonly kind: "sell" | "mortgage";
	readonly label: string;
	/** Credits handed back (50% of list price, rounded down). */
	readonly refund: number;
}

/**
 * Something the acting crew can still choose between while the turn is open.
 * The UI turns a decision into buttons; the engine is what applies them.
 */
export type Decision =
	| {
			readonly kind: "purchase";
			readonly playerId: string;
			readonly spaceIndex: number;
			readonly price: number;
	  }
	| {
			/** Hostile Takeover: buy an un-upgraded planet *out of* another crew. */
			readonly kind: "takeover";
			readonly playerId: string;
			readonly spaceIndex: number;
			/** Crew that currently holds the deed. */
			readonly ownerId: string;
			/** `2×` the list price, which is what the landlord is paid. */
			readonly price: number;
	  }
	| {
			readonly kind: "build";
			readonly playerId: string;
			readonly spaceIndex: number;
			readonly tier: BuildTier;
			readonly label: string;
			readonly cost: number;
	  }
	| {
			readonly kind: "liquidation";
			readonly playerId: string;
			/** What is still owed (rent, or fuel for the Event Horizon). */
			readonly debt: number;
			/** Ship id owed the money, or `''` when the bank is collecting. */
			readonly creditorId: string;
	  }
	| { readonly kind: "victory"; readonly winnerId: string };

/** How a match ends when the last-crew-standing rule (or the round cap) fires. */
export interface MatchResult {
	readonly kind: "victory";
	readonly winnerId: string;
	readonly reason: "last-crew-standing" | "round-cap";
}

/** A ship that is travelling, or standing at a named space. */
export interface Ship {
	readonly id: string;
	/** Display name of the pilot; mirrors `id` until the setup screen renames it. */
	readonly name: string;
	/** Pilot rank, shown under the name in the HUD. */
	readonly role: string;
	readonly hue: ShipHue;
	readonly shipClass: ShipClass;
	/** Card ids this crew is holding (Escape Thrusters is the only keeper). */
	readonly kept: readonly string[];
	readonly credits: number;
	readonly zone: PlayerZone;
	/** Space index of `zone`. */
	readonly position: number;
	/** True while trapped inside the Event Horizon (Black Hole, space 14). */
	readonly inBlackHole: boolean;
	/** How many consecutive trapped turns have been burnt inside the Black Hole. */
	readonly blackHoleTurns: number;
	/** True once the Mission Grant has been paid for *landing* on Earth. */
	readonly earthBonusApplied: boolean;
	/** True when this ship's last flight was an escape from the Black Hole. */
	readonly escapedThisTurn: boolean;
	/** Eliminated ships are skipped in turn order and can no longer be paid. */
	readonly bankrupt: boolean;
	/** Flight of the most recent roll; `null` while the next roll is pending. */
	readonly path: Movement | null;
}

/**
 * Colour groups. Each planet/moon pair shares a group with that group's Warp
 * Gate, which is what doubles rent once a pair is complete (Milestone 2 rules).
 */
export type PropertyGroup =
	| "innerRock"
	| "redFrontier"
	| "asteroidBelt"
	| "jovian"
	| "ringedSector"
	| "iceGiants"
	| "kuiper"
	| "homeOrbit"
	| "warpGates"
	| "special";

/** Every board space is one of these five shapes. */
export type SpaceKind = "planet" | "warpGate" | "anomaly" | "transmission" | "corner";

/** What the UI paints a tile with: hull, warp gate, or void-station chrome. */
export type TileSurface = "planet" | "gate" | "card" | "corner";

/** Common geometry and copy shared by every space. */
export interface SpaceBase {
	readonly index: number;
	readonly name: string;
	/** Compressed label for narrow tiles and the Property Inspector title. */
	readonly shortLabel: string;
	/** 1-8 grid column of this space's *centre* on the 8×8 board. */
	readonly col: number;
	/** 1-8 grid row of this space's *centre* on the 8×8 grid. */
	readonly row: number;
	readonly kind: SpaceKind;
	readonly group: PropertyGroup;
	/** Hex accent derived from `group`. */
	readonly color: string;
	/** Visual chrome family driven by `kind`. */
	readonly surface: TileSurface;
	readonly description: string;
	/** Space index a flight warps *onward* to when it lands exactly here. */
	readonly warpTo?: number;
}

/** A colonised planet or moon. `rentTiers` = bare, 1-3 Outposts, Starbase. */
export interface PropertySpace extends SpaceBase {
	readonly kind: "planet";
	readonly group: Exclude<PropertyGroup, "warpGates" | "special">;
	readonly basePrice: number;
	/** Credits a Starbase costs to park (and half of it to sell one back). */
	readonly starbaseCost: number;
	/** Credits an Outpost costs to park (and half of it to sell one back). */
	readonly outpostCost: number;
	readonly rentTiers: readonly [number, number, number, number, number];
}

/** A Warp Gate (Galaxy). Rent scales with how many gates its owner holds. */
export interface GalaxySpace extends SpaceBase {
	readonly kind: "warpGate";
	readonly group: "warpGates";
	readonly basePrice: number;
	/** Rent while its owner holds 1, 2, 3, then all 4 Warp Gates. */
	readonly rentByCount: readonly [number, number, number, number];
	/** Where a ship warps to when it lands here. */
	readonly warpTo: number;
}

/** A draw pile space (Cosmic Anomaly or Subspace Transmission). */
export interface CardSpace extends SpaceBase {
	readonly kind: "anomaly" | "transmission";
	readonly group: "special";
}

/** Earth (GO), the two Wormholes, and the Black Hole. */
export interface CornerSpace extends SpaceBase {
	readonly kind: "corner";
	readonly group: "special";
	readonly effect: "grant" | "warp" | "blackHole";
	/** Where a ship warps to when it lands here (`effect: 'warp'` only). */
	readonly warpTo?: number;
}

export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

/** One of the four marker slots inside a space's 2×2 token sub-grid. */
export type OccupantSlotIndex = 0 | 1 | 2 | 3;

/** How a ship marker earned its slot: whose turn it is, or a faded marker. */
export type OccupantKind = "active" | "queued" | "ghost";

/** A ship marker that belongs on a named space (never stacked on a peer). */
export interface Occupant {
	/** Space index this marker is painted on. */
	readonly index: number;
	readonly playerId: string;
	/** Ship id, painted inside the marker (`P1` … `P4`). */
	readonly label: string;
	readonly hue: ShipHue;
	readonly shipClass: ShipClass;
	readonly kind: OccupantKind;
	/** 0-3 inside the space's 2×2 sub-grid. */
	readonly slot: OccupantSlotIndex;
}

/** Every marker that must be painted on one space, in paint order. */
export interface OccupantSlot {
	readonly index: number;
	readonly occupants: readonly Occupant[];
}

/** One line of turn history. The newest lines survive in state (log cap). */
export interface GameLogEntry {
	readonly id: number;
	/** Acting ship id, or `''` for system messages. */
	readonly playerId: string;
	readonly message: string;
	/** True while the line still needs a decision from the crew. */
	readonly pending?: boolean;
}

/** Modular rules table. UI reads these instead of hard-coding numbers. */
export interface EngineSettings {
	/** Sides per die (a future Blazing Solar Winds twist rolls three). */
	readonly dieFaces: number;
	/** Credits collected for passing or landing on Earth. */
	readonly missionGrant: number;
	/** Fuel credits burned to buy a way out of the Event Horizon. */
	readonly fuelEscapeCost: number;
	/** Turn cap inside the Black Hole before fuel is paid automatically. */
	readonly trappedTurnLimit: number;
	/** Credits each crew launches with. */
	readonly startCredits: number;
	/** Full laps of turn order before the match is called on net worth. */
	readonly roundCap: number;
	/**
	 * How the winner is crowned when `roundCap` runs out: `"credits"` only
	 * counts what is in the hold, `"netWorth"` counts credits plus property.
	 */
	readonly roundCapScoring: "credits" | "netWorth";
}

/** The optional Fast-Pace Modifiers a match can be played with. */
export interface ModifierConfig {
	readonly quickStart: boolean;
	readonly turnLimit: boolean;
	readonly hostileTakeover: boolean;
}

/** The complete, serialisable game state. Never mutated in place. */
export interface GameState {
	/** Persistence schema version; bump it when the save shape changes. */
	readonly schemaVersion: number;
	readonly boardId: string;
	readonly players: readonly Ship[];
	readonly currentPlayerIndex: number;
	readonly phase: TurnState;
	/** The last roll, or `null` while the next roll is pending. */
	readonly lastRoll: DiceRoll | null;
	readonly log: readonly GameLogEntry[];
	/** One round = every surviving ship rolling once. */
	readonly round: number;
	/** Turn index, so two draws in one round are never mistaken for each other. */
	readonly turn: number;
	/** Every deed on the board, in space-index order. */
	readonly holdings: readonly Holding[];
	/** Both draw piles, shuffled at the start of the match. */
	readonly decks: Record<DeckId, Deck>;
	/** The card the last roll drew (the UI shows it in a Dialog). */
	readonly lastCard: DrawnCard | null;
	/** The optional Speed Modifiers this match was started with. */
	readonly modifiers: ModifierConfig;
	/** The decision the acting crew still owes, or `null` while the deck is idle. */
	readonly decision: Decision | null;
	/** Set the moment only one crew is still playing. */
	readonly result: MatchResult | null;
	readonly settings: EngineSettings;
}
