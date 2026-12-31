/**
 * Core domain types for Space Monopoly.
 * Pure TypeScript — no Svelte or DOM imports allowed in `src/lib/engine/`.
 * All state must stay JSON-serializable (M4 localStorage save parity).
 */

/** The 8 planetary sector color groups (pairs of properties). */
export type SectorGroup =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

/** The four corner spaces with unique mechanics. */
export type CornerKind = "earth" | "wormhole-alpha" | "blackhole" | "wormhole-beta";

/** Transmission card decks (M3+). */
export type DeckKind = "anomaly" | "subspace";

/** Fleet hull classes — one bespoke SVG token per class. */
export type HullClass = "vanguard" | "cassini" | "helios" | "aegis";

export interface PropertySpace {
	kind: "property";
	index: number;
	name: string;
	group: SectorGroup;
	price: number;
	rentTiers: number[];
}

export interface GalaxySpace {
	kind: "galaxy";
	index: number;
	name: string;
}

export interface CardSpace {
	kind: "card";
	index: number;
	name: string;
	deck: DeckKind;
}

export interface CornerSpace {
	kind: "corner";
	index: number;
	name: string;
	corner: CornerKind;
}

/** Discriminated union of every space on the 28-space ring. */
export type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

export interface Player {
	id: string;
	name: string;
	hull: HullClass;
	credits: number;
	/** Clockwise ring index 0–27. */
	position: number;
	inBlackHole: boolean;
	/** Trapped turns already served (0 when freshly trapped). */
	blackHoleTurns: number;
	eliminated: boolean;
}

export type Phase = "awaiting-roll" | "awaiting-end";

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	turnNumber: number;
	phase: Phase;
}

export interface DiceRoll {
	dice: [number, number];
	total: number;
	isDoubles: boolean;
}

/** Events emitted by a turn — the view-layer choreography contract. */
export type TurnEvent =
	| { type: "earth-grant"; amount: number }
	| { type: "wormhole-warp"; from: number; to: number }
	| { type: "blackhole-capture" }
	| { type: "blackhole-escape"; method: "doubles" | "fuel" | "auto-fuel" }
	| { type: "blackhole-stuck" };

/** Full observable outcome of one `rollDiceAndMove` call. */
export interface TurnResult {
	playerId: string;
	dice: DiceRoll;
	/** Ring index the player started the roll from. */
	from: number;
	/** Spaces stepped through, in order (empty when stuck in the Black Hole). */
	path: number[];
	/** Final ring index after movement and any wormhole warp. */
	landed: number;
	events: TurnEvent[];
	/** Net credit change from this turn (grants minus fuel payments). */
	creditsDelta: number;
}

/** Injectable random source (0 ≤ x < 1), defaulting to `Math.random`. */
export type Rng = () => number;

/** Roll a fair six-sided die from an RNG. */
export function rollDie(rng: Rng): number {
	return Math.floor(rng() * 6) + 1;
}
