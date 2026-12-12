/**
 * Core domain types for Space Monopoly.
 *
 * Pure TypeScript — no Svelte or DOM imports allowed in this module.
 */

export type PlayerCount = 2 | 3 | 4;

export interface DiceRoll {
	d1: number;
	d2: number;
}

export interface Player {
	id: number;
	name: string;
	/** Accent color used by the UI for tokens, badges and panel tints. */
	color: string;
	/** Ship icon key (see ui icon registry) shown in HUD and setup screens. */
	icon: string;
	/** Current space index (0-27). */
	position: number;
	credits: number;
	/** True when the player is trapped in the Black Hole (Space 14). */
	inBlackHole: boolean;
	/** Number of consecutive trapped turns the player has endured. */
	blackHoleTurns: number;
	/** Card def ids kept by this player (e.g. Escape Thrusters). */
	keptCards: string[];
	/** Bankrupt players are skipped in turn order and can no longer act. */
	eliminated: boolean;
}

/** Fast-Pace Modifiers toggled at game setup. */
export interface SpeedModifiers {
	/** Deal 2 random unowned properties to each player at game start. */
	quickStart: boolean;
	/** End the match after 20 rounds; highest net worth wins. */
	turnLimit: boolean;
	/** Landing on an opponent's un-upgraded planet offers a 2x takeover. */
	hostileTakeover: boolean;
}

export interface LogEntry {
	id: number;
	text: string;
}

/** Ownership record for a property or galaxy space (keyed by space index). */
export interface PropertyOwnership {
	/** Player id of the owner. */
	ownerId: number;
	/**
	 * Building tier: 0 = none, 1–3 = Outposts, 4 = Starbase.
	 * Galaxies never carry upgrades (always 0).
	 */
	upgrades: number;
	/** A mortgaged space collects no rent and cannot be upgraded. */
	mortgaged: boolean;
}

/**
 * An on-landing prompt waiting for the active player's input.
 * Exactly one interaction exists at a time; it is cleared by each engine action.
 */
export type PendingInteraction =
	| { kind: "buy"; spaceIndex: number }
	| { kind: "upgrade"; spaceIndex: number }
	| { kind: "liquidate"; spaceIndex: number; creditorId: number; rent: number }
	| { kind: "hostile-takeover"; spaceIndex: number; sellerId: number; amount: number; rent: number }
	| { kind: "card"; cardId: string; outcome: string[] };

export interface GameState {
	players: Player[];
	currentPlayerIndex: number;
	turn: number;
	lastRoll: DiceRoll | null;
	log: LogEntry[];
	logSeq: number;
	/** Ownership records keyed by space index (planets, moons, galaxies). */
	properties: Record<number, PropertyOwnership>;
	/** On-landing prompt blocking further actions until resolved. */
	pendingInteraction: PendingInteraction | null;
	/** Shuffled, non-repeating card decks (two card types). */
	decks: CardDecks;
	/** Fast-Pace Modifiers active for this match. */
	speedModifiers: SpeedModifiers;
}

/** Shuffled, non-repeating discard/reshuffle decks keyed by card type. */
export interface CardDecks {
	"cosmic-anomaly": CardDeckState;
	"subspace-transmission": CardDeckState;
}

export interface CardDeckState {
	/** Card def ids remaining in the shuffled draw pile. */
	drawPile: string[];
	/** Card def ids drawn and discarded (not kept by any player). */
	discardPile: string[];
}

/* ------------------------------------------------------------------ */
/* Board spaces                                                         */
/* ------------------------------------------------------------------ */

export type SpaceKind = "corner" | "property" | "galaxy" | "card";

export type CornerKind = "earth" | "wormhole-alpha" | "black-hole" | "wormhole-beta";

export type CardType = "cosmic-anomaly" | "subspace-transmission";

export type PropertyGroupId =
	| "inner-rock"
	| "red-frontier"
	| "asteroid-belt"
	| "jovian-system"
	| "ringed-sector"
	| "ice-giants"
	| "kuiper-edge"
	| "home-orbit";

export interface BaseSpace {
	index: number;
	name: string;
	/** 8x8 CSS grid coordinates (0-indexed), top-left is (0, 0). */
	row: number;
	col: number;
	kind: SpaceKind;
	description: string;
}

export interface CornerSpace extends BaseSpace {
	kind: "corner";
	corner: CornerKind;
}

export interface PropertySpace extends BaseSpace {
	kind: "property";
	groupId: PropertyGroupId;
	groupName: string;
	/** Hex accent for the color group, used by the board UI. */
	groupColor: string;
	/** Base price in credits. */
	price: number;
	/** Rent tiers: [base, outpost 1, outpost 2, outpost 3, starbase]. */
	rentTiers: readonly [number, number, number, number, number];
}

export interface GalaxySpace extends BaseSpace {
	kind: "galaxy";
	/** Base rent before any multi-galaxy scaling. */
	baseRent: number;
	/** Base price in credits. */
	price: number;
}

export interface CardSpace extends BaseSpace {
	kind: "card";
	cardType: CardType;
}

export type Space = CornerSpace | PropertySpace | GalaxySpace | CardSpace;

/** Discriminated-union guard helpers kept in engine/ for UI use. */

export function isCorner(space: Space): space is CornerSpace {
	return space.kind === "corner";
}

export function isProperty(space: Space): space is PropertySpace {
	return space.kind === "property";
}

export function isGalaxy(space: Space): space is GalaxySpace {
	return space.kind === "galaxy";
}

export function isCard(space: Space): space is CardSpace {
	return space.kind === "card";
}

/** RNG injected into the engine for deterministic tests. */
export type Rng = () => number;
