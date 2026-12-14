/**
 * Core domain types for the Space Monopoly engine.
 *
 * Pure TypeScript only — no Svelte, no DOM imports (see docs/ENGINEERING.md §1).
 * The engine computes rules; the view layer animates toward the settled state.
 */

/** How many spaces ring the board (the perimeter of the 8×8 grid). */
export const SPACE_COUNT = 28;

/** Kinds of spaces the engine treats differently (discriminates {@link Space}). */
export type SpaceType = "corner" | "property" | "galaxy" | "anomaly" | "transmission";

/**
 * Colour-group ids. Owning both members of a property pair grants the System
 * Bonus (double rent + Starbase tier) once the economy lands in M2.
 * `'warp'` groups the four Galaxies together (warp-gate rent scaling).
 */
export type ColorGroup =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit"
	| "warp";

/** Shared shape of every space on the board. */
export interface SpaceBase {
	/** Clockwise index from Earth, 0–27. */
	readonly index: number;
	readonly name: string;
	/** Compact label for tiles too narrow for the full name (1440×900 & 768×1024). */
	readonly short: string;
	readonly type: SpaceType;
	/** Row on the 8×8 CSS grid, counted **from the top** (0 = top edge, 7 = bottom edge). */
	readonly row: number;
	/** Column on the 8×8 CSS grid, from the left (0–7). Perimeter cells have `col === 0 || col === 7` or `row === 0 || row === 7`. */
	readonly col: number;
	/** Neon accent (hex) — tile colour bar, minimap dots, inspector chrome. */
	readonly color: string;
	/** Tooltip / inspector flavour text. */
	readonly flavor: string;
}

/** Ownable planet or moon. `rentTiers` = [base, outpost×1, outpost×2, outpost×3, starbase]. */
export interface PropertySpace extends SpaceBase {
	readonly type: "property";
	/** Colour pair this body belongs to (System Bonus partner). */
	readonly group: ColorGroup;
	/** Indexes of the other space(s) in the same pair (empty ⇒ lone billiard ball). */
	readonly members: readonly number[];
	readonly price: number;
	readonly rentTiers: readonly [number, number, number, number, number];
}

/** Galaxy / warp gate. Rent scales with how many warp gates the owner holds. */
export interface GalaxySpace extends SpaceBase {
	readonly type: "galaxy";
	readonly group: "warp";
	/** The other warp gates. */
	readonly members: readonly number[];
	readonly price: number;
	readonly rentTiers: readonly [number, number, number, number];
}

/** Card-draw space (Cosmic Anomaly or Subspace Transmission — decks land in M2). */
export interface CardSpace extends SpaceBase {
	readonly type: "anomaly" | "transmission";
}

/** Corner space (Earth, the Wormholes, the Black Hole). */
export interface CornerSpace extends SpaceBase {
	readonly type: "corner";
}

/** Any space on the board — discriminated by `type`. */
export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

/** One player's ship: money + position + containment state. */
export interface Player {
	readonly id: string;
	name: string;
	color: string;
	/** Glyph painted on the ship's board token (custom rosters land in M3). */
	icon: string;
	credits: number;
	/** Settled space index (0–27). Authoritative — the view animates toward this. */
	position: number;
	/** True while the ship is trapped in the Event Horizon (Black Hole in M1). */
	inBlackHole: boolean;
	/** Trapped turns spent so far (doubles, or a paid/auto buy-out on the third, frees the ship). */
	blackHoleTurns: number;
	/** Eliminated by bankruptcy — the ship is withdrawn and skipped in turn order. */
	bankrupt: boolean;
	/** Keepable card ids held in hand (Escape Thrusters). Spent cards return to the deck discard. */
	hand: string[];
}

/**
 * Who owns a tile and what stands on it.
 * `buildings` is the rent tier index: 0–3 = number of Outposts, 4 = Starbase.
 * A mortgaged deed pays no rent (and builds nothing) until redeemed —
 * mortgage is a liquidation lever, not a permanent scar.
 */
export interface PropertyState {
	readonly ownerId: string;
	mortgaged: boolean;
	buildings: number;
}

/** A single die face, 1–6. */
export type Die = 1 | 2 | 3 | 4 | 5 | 6;

/** Turn phase: roll dice first, then act (M2 actions run in the `'action'` phase). */
export type GamePhase = "roll" | "action";

/**
 * How the turn's roll resolved — drives the token animation in the view:
 * - `move`   — normal travel (path may cross Earth/warp gates).
 * - `trapped`— travel that ended by entering the Black Hole's hold.
 * - `escape` — the trapped ship broke free and moved (doubles or forced buy-out).
 * - `held`   — an escape attempt failed; the ship stayed in the Event Horizon (empty path).
 */
export type MoveKind = "move" | "trapped" | "escape" | "held";

/** The current turn's dice result and travel path, kept for the HUD / token animation. */
export interface MoveRecord {
	readonly playerId: string;
	readonly dice: readonly [Die, Die];
	readonly kind: MoveKind;
	/** Space indexes travelled, in order — warp jumps are single hops on the board. */
	readonly path: readonly number[];
	/**
	 * Mission-Grant credits (₡) the travel paid for (0 = none; EARTH_GRANT for
	 * one Earth flyby, 2 × EARTH_GRANT if a warp exit re-crossed the orbit).
	 * The view's floating `+200 CR` badge reads THIS flag, so the flyby effect
	 * can never contradict the rules that already settled (docs/ENGINEERING.md §1).
	 */
	readonly grant: number;
}

export type LogTone = "info" | "gain" | "warp" | "danger";

/** Which of the two card decks a draw or prompt refers to. */
export type DeckId = "anomaly" | "transmission";

/**
 * One deck's cycling state: `draw` is the face-down stack (next card first),
 * `discard` the used pile. When `draw` empties, `discard` reshuffles into it —
 * no card repeats until the whole deck has cycled.
 */
export interface DeckPile {
	draw: string[];
	discard: string[];
}

/** Both decks, keyed by {@link DeckId}. */
export interface Decks {
	anomaly: DeckPile;
	transmission: DeckPile;
}

/** The optional pre-game Fast-Pace Modifiers (never on unless toggled at Setup). */
export interface SpeedModifiers {
	/** Deal each pilot two random unowned properties before the first roll. */
	quickStart: boolean;
	/** End the match after 20 rounds (one round = one turn per crew); highest net worth wins. */
	turnLimit: boolean;
	/** Landing on an opponent's unfortified planet may buy it out for 2× base price. */
	hostileTakeover: boolean;
}

/** The mechanical result a card produces once drawn. */
export type CardEffect =
	| { readonly kind: "gain"; readonly credits: number }
	| { readonly kind: "pay"; readonly credits: number }
	| { readonly kind: "gainPerDeed"; readonly credits: number }
	| { readonly kind: "payPerDeed"; readonly credits: number }
	| { readonly kind: "advance"; readonly steps: number }
	| { readonly kind: "back"; readonly steps: number }
	| { readonly kind: "jumpTo"; readonly space: number }
	/** Kept in hand until spent (Escape Thrusters) — never auto-resolves. */
	| { readonly kind: "keep" };

/** A card's static definition (decks live in `cards.ts`; state tracks ids only). */
export interface CardDef {
	readonly id: string;
	readonly deck: DeckId;
	readonly name: string;
	/** Compact glyph for the draw dialog and activity log. */
	readonly icon: string;
	/** Player-facing rule text shown in the draw dialog. */
	readonly text: string;
	readonly effect: CardEffect;
}

/** One line in the Center-HUD activity log (kept short via `addLog`). */
export interface LogEntry {
	readonly id: number;
	readonly playerId: string;
	readonly text: string;
	readonly tone: LogTone;
}

/**
 * A modal prompt awaiting the active player's answer — the engine's way of
 * telling the view which dialog to show. Exactly one prompt is ever pending.
 * - `buy`      — an unclaimed property: Buy or Pass.
 * - `build`    — own a planet: build an Outpost / raise a Starbase, or skip.
 * - `liquidate`— rent debt exceeds the payer's credits: raise funds or go bust.
 */
export type Prompt =
	| { readonly kind: "buy"; readonly playerId: string; readonly spaceIndex: number }
	| { readonly kind: "build"; readonly playerId: string; readonly spaceIndex: number }
	| {
			readonly kind: "liquidate";
			readonly playerId: string;
			readonly debt: number;
			readonly creditorId: string | null;
	  }
	/** Hostile Takeover toggle: annex the landed enemy deed for 2× price, or pay rent as normal. */
	| { readonly kind: "takeover"; readonly playerId: string; readonly spaceIndex: number }
	/** A drawn card awaiting the pilot's acknowledgement (its effect already applied). */
	| {
			readonly kind: "card";
			readonly playerId: string;
			readonly spaceIndex: number;
			readonly deck: DeckId;
			readonly cardId: string;
	  };

/**
 * The whole match state — an immutable-by-convention value; every engine
 * transition clone-then-modifies, so tests (and the M4 localStorage layer)
 * can treat each state as a plain data snapshot.
 */
export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	phase: GamePhase;
	dice: readonly [Die, Die] | null;
	lastMove: MoveRecord | null;
	log: LogEntry[];
	nextLogId: number;
	turn: number;
	/** Space index → ownership record (unowned spaces simply have no entry). */
	properties: Record<number, PropertyState>;
	/** The dialog prompt currently awaiting an answer (null = free to act). */
	prompt: Prompt | null;
	/** Both card decks, cycling draw → discard → reshuffle (never repeats mid-cycle). */
	decks: Decks;
	/** Which optional Fast-Pace Modifiers this match is playing with. */
	modifiers: SpeedModifiers;
	/** Turns taken per player id — the Turn Limit modifier crowns the richest crew at 20. */
	turnsTaken: Record<string, number>;
}

/** Allowed player counts (validated by `createGame`; the engine itself is count-agnostic). */
export type PlayerCount = 2 | 3 | 4;

/** Source of randomness for dice — injected so tests (and E2E) stay deterministic. */
export type Rng = () => number;
