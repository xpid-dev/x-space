/**
 * Core domain types for the Space Monopoly engine.
 * Pure TypeScript — zero Svelte/DOM imports allowed in this directory.
 */

/** Hull classes of the four fleet ship tokens (bespoke SVG silhouettes in the view layer). */
export type HullId = "vanguard" | "cassini" | "helios" | "aegis";

/** The 8 planetary sector identities (map to `--sector-*` CSS tokens). */
export type SectorId =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

/** Card deck tags for the two transmission decks (M3 consumes them; M1 pins placement). */
export type CardDeck = "cosmic-anomaly" | "subspace-transmission";

export type SpaceKind = "earth" | "wormhole" | "blackhole" | "property" | "galaxy" | "card";

export interface CornerSpace {
	readonly index: number;
	readonly kind: "earth" | "wormhole" | "blackhole";
	readonly name: string;
}

export interface PropertySpace {
	readonly index: number;
	readonly kind: "property";
	readonly name: string;
	readonly sector: SectorId;
	/** Base purchase price in Credits (documented default, M1 rules do not consume it). */
	readonly price: number;
	/**
	 * Rent ladder: [base, outpost1, outpost2, outpost3, starbase].
	 * Pinned now (M2 economy consumes it); M1 only asserts data shape.
	 */
	readonly rentTiers: readonly [number, number, number, number, number];
}

export interface GalaxySpace {
	readonly index: number;
	readonly kind: "galaxy";
	readonly name: string;
	/** Purchase price in Credits. */
	readonly price: number;
	/** Rent ladder indexed by how many Galaxies the owner controls (1–4). */
	readonly rentTiers: readonly [number, number, number, number];
}

export interface CardSpace {
	readonly index: number;
	readonly kind: "card";
	readonly name: string;
	readonly deck: CardDeck;
}

export type Space = CornerSpace | PropertySpace | GalaxySpace | CardSpace;

/**
 * Turn lifecycle:
 * - `setup`: pre-launch (view layer only; `createGame` starts at `awaiting-roll`).
 * - `awaiting-roll`: active player may roll.
 * - `trapped-roll`: active player is in the Black Hole — roll (doubles escape) or burn fuel.
 * - `awaiting-end`: roll resolved (or fuel burned); only `endTurn` may advance.
 */
export type Phase = "setup" | "awaiting-roll" | "awaiting-end" | "trapped-roll";

export interface Player {
	readonly id: string;
	readonly hull: HullId;
	readonly callsign: string;
	/** Livery color (hex) used for token tinting. */
	readonly livery: string;
	position: number;
	credits: number;
	inBlackHole: boolean;
	/** Consecutive trapped turns spent; auto fuel-pay fires at the limit (3). */
	blackHoleTurns: number;
}

export interface GameState {
	readonly phase: Phase;
	readonly players: readonly Player[];
	readonly currentPlayerIndex: number;
	/** Increments when play wraps back to player index 0. */
	readonly round: number;
	/** Dice of the most recent roll (view-layer dice tray readout); null before any roll. */
	readonly lastRoll: readonly [number, number] | null;
}

/** Observable outcome of a single roll, consumed by the view-layer choreography queue. */
export interface TurnEvents {
	readonly playerIndex: number;
	readonly dice: readonly [number, number];
	readonly total: number;
	readonly doubles: boolean;
	/** Tiles stepped tile-by-tile (excludes the wormhole jump); empty when trapped without movement. */
	readonly path: readonly number[];
	/** True when passing or landing exactly on Earth (Space 0) — +200 CR Mission Grant. */
	readonly earthPayout: boolean;
	/** Wormhole warp 7→21 or 21→7 (never chained). */
	readonly warp: { readonly from: number; readonly to: number } | null;
	/** Landed in the Black Hole this roll. */
	readonly captured: boolean;
	/** Escaped the Black Hole this roll (doubles) or via auto fuel-pay (turn limit). */
	readonly escaped: boolean;
	/** Credits auto-paid for fuel on the escaping turn-limit roll. */
	readonly autoFuelPaid: number;
	readonly creditsAfter: number;
	readonly trappedTurnsAfter: number;
}

export interface TurnOutcome {
	readonly state: GameState;
	readonly events: TurnEvents;
}

/** Codes for illegal-action rejections (thrown as `EngineError`). */
export type EngineErrorCode =
	| "INVALID_PHASE"
	| "INVALID_PLAYER_COUNT"
	| "INVALID_DICE"
	| "NOT_TRAPPED";
