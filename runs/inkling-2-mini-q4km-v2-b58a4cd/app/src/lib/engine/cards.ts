/**
 * Space Monopoly — Interstellar Card Decks (Milestone 3).
 *
 * Two shuffled, non-repeating discard/reshuffle decks:
 *   Cosmic Anomaly       (14 cards) — high-variance, movement-heavy events
 *   Subspace Transmission (14 cards) — economy & utility events
 *
 * Draws come from a shuffled deck and go to a discard pile. When a deck is
 * exhausted the discard pile is shuffled and becomes the new deck — so no
 * card repeats until every card in the deck has been drawn exactly once.
 * Kept cards (Escape Thrusters) live in the ship's hold and never return to
 * the deck, so they may never be re-drawn from their own pile.
 *
 * This module is pure: no Svelte, DOM, or browser imports.
 */
import type { Rng } from "./types";
import { ESCAPE_THRUSTERS_ID } from "./types";

export type DeckName = "cosmic-anomaly" | "subspace-transmission";

export type CardEffect =
	| { type: "teleport"; to: number }
	| { type: "move"; delta: number }
	| { type: "grant"; amount: number }
	| { type: "pay"; amount: number }
	| { type: "grantPerGalaxy"; amount: number }
	| { type: "grantPerOutpost"; amount: number }
	| { type: "grantPerStarbase"; amount: number }
	| { type: "grantPerProperty"; amount: number }
	| { type: "payPerOutpost"; amount: number }
	| { type: "payPerStarbase"; amount: number }
	| { type: "keep"; keep: string };

export interface CardDef {
	/** Unique catalog id. */
	id: string;
	deck: DeckName;
	title: string;
	/** One-line summary for the card dialog ("+150 Cr", "Pay 25 per Outpost"). */
	summary: string;
	/** Short flavor line (quoted when the card is drawn). */
	flavor: string;
	/** Lucide icon id (the view maps ids to components). */
	icon: string;
	/** The effect applied to the ship when the card is drawn. */
	effect: CardEffect;
}

export interface DeckState {
	name: DeckName;
	/** Remaining unseen cards (shuffled). */
	deck: CardDef[];
	/** Drawn cards that did not survive the draw (Escape Thrusters is not stored here). */
	discard: CardDef[];
}

export const COSMIC_ANOMALY_CARDS: readonly CardDef[] = [
	{
		id: "gravity-surge",
		deck: "cosmic-anomaly",
		title: "Gravity Surge",
		summary: "Pulled directly into the Black Hole",
		flavor: "A sudden lurch of spacetime — the Event Horizon pulls you in.",
		icon: "eclipse",
		effect: { type: "teleport", to: 14 },
	},
	{
		id: "hyperjump",
		deck: "cosmic-anomaly",
		title: "Hyperjump",
		summary: "Advance directly to The Moon",
		flavor: "A thumbtack settles into the fabric of space. Thumbtack… thumbtack.",
		icon: "orbit",
		effect: { type: "teleport", to: 27 },
	},
	{
		id: "warp-distortion",
		deck: "cosmic-anomaly",
		title: "Warp Distortion",
		summary: "Advance 3 spaces",
		flavor: "The current of space warps ahead of your engines.",
		icon: "wind",
		effect: { type: "move", delta: 3 },
	},
	{
		id: "gravitational-tide",
		deck: "cosmic-anomaly",
		title: "Gravitational Tide",
		summary: "Advance 14 spaces (half the board)",
		flavor: "The whole sky leans its weight onto your hull.",
		icon: "waves-horizontal",
		effect: { type: "move", delta: 14 },
	},
	{
		id: "nebula-drift",
		deck: "cosmic-anomaly",
		title: "Nebula Drift",
		summary: "Retreat 3 spaces",
		flavor: "A haze of gas and dust pulls the ship backward.",
		icon: "cloud",
		effect: { type: "move", delta: -3 },
	},
	{
		id: "thin-air",
		deck: "cosmic-anomaly",
		title: "Thin Air",
		summary: "Retreat 14 spaces (half the board)",
		flavor: "With the bulkhead at the thin end, the vacuum swallows the drive.",
		icon: "wind",
		effect: { type: "move", delta: -14 },
	},
	{
		id: "solar-flare",
		deck: "cosmic-anomaly",
		title: "Solar Flare",
		summary: "Pay 25 Cr per Outpost owned",
		flavor: "The sun coughs, then answers back.",
		icon: "sun",
		effect: { type: "payPerOutpost", amount: 25 },
	},
	{
		id: "asteroid-storm",
		deck: "cosmic-anomaly",
		title: "Asteroid Storm",
		summary: "Pay 50 Cr",
		flavor: "Hundreds of boulders, zero mercy.",
		icon: "cloud-lightning",
		effect: { type: "pay", amount: 50 },
	},
	{
		id: "radiation-burst",
		deck: "cosmic-anomaly",
		title: "Radiation Burst",
		summary: "Pay 100 Cr",
		flavor: "The air tastes metallic. The suit logs scream.",
		icon: "atom",
		effect: { type: "pay", amount: 100 },
	},
	{
		id: "stellar-flare",
		deck: "cosmic-anomaly",
		title: "Stellar Flare",
		summary: "Pay 150 Cr",
		flavor: "The star reacts. The fleet pays for the misunderstanding.",
		icon: "flame",
		effect: { type: "pay", amount: 150 },
	},
	{
		id: "comet-kiss",
		deck: "cosmic-anomaly",
		title: "Comet Kiss",
		summary: "Collect 75 Cr",
		flavor: "Something faint drifts past, humming in survivor's tunes.",
		icon: "sparkles",
		effect: { type: "grant", amount: 75 },
	},
	{
		id: "stellar-freight",
		deck: "cosmic-anomaly",
		title: "Stellar Freight",
		summary: "Collect 120 Cr",
		flavor: "A derelict freighter settles its outstanding debts.",
		icon: "package-open",
		effect: { type: "grant", amount: 120 },
	},
	{
		id: "stardust-sweep",
		deck: "cosmic-anomaly",
		title: "Stardust Sweep",
		summary: "Collect 40 Cr per Planet/Moon owned",
		flavor: "Stars leave residue that funds the foundries.",
		icon: "star",
		effect: { type: "grantPerProperty", amount: 40 },
	},
	{
		id: "cosmic-echo",
		deck: "cosmic-anomaly",
		title: "Cosmic Echo",
		summary: "Collect 75 Cr per Starbase owned",
		flavor: "A repeating signal repeats back the value of every antenna array.",
		icon: "radio",
		effect: { type: "grantPerStarbase", amount: 75 },
	},
];

export const SUBSPACE_TRANSMISSION_CARDS: readonly CardDef[] = [
	{
		id: "mining-dividend",
		deck: "subspace-transmission",
		title: "Mining Dividend",
		summary: "Collect 100 Cr",
		flavor: "The ledger credits the fleet, as it should.",
		icon: "hand-coins",
		effect: { type: "grant", amount: 100 },
	},
	{
		id: ESCAPE_THRUSTERS_ID,
		deck: "subspace-transmission",
		title: "Escape Thrusters",
		summary: "Keep this card — escape the Black Hole for free",
		flavor: "A stripped-down escape pod, mounted in the deadhold for exactly this.",
		icon: "rocket",
		effect: { type: "keep", keep: ESCAPE_THRUSTERS_ID },
	},
	{
		id: "hull-repair",
		deck: "subspace-transmission",
		title: "Hull Repair",
		summary: "Pay 50 Cr",
		flavor: "Maintenance is the price of a long journey.",
		icon: "wrench",
		effect: { type: "pay", amount: 50 },
	},
	{
		id: "fuel-cache",
		deck: "subspace-transmission",
		title: "Fuel Cache",
		summary: "Collect 80 Cr",
		flavor: "A crate of reactors, delivered ahead of the fleet.",
		icon: "fuel",
		effect: { type: "grant", amount: 80 },
	},
	{
		id: "scientific-grant",
		deck: "subspace-transmission",
		title: "Scientific Grant",
		summary: "Collect 150 Cr",
		flavor: "The institute funds your research.",
		icon: "telescope",
		effect: { type: "grant", amount: 150 },
	},
	{
		id: "deep-space-ledger",
		deck: "subspace-transmission",
		title: "Deep Space Ledger",
		summary: "Collect 200 Cr",
		flavor: "The ledger closes. It pays on the balance.",
		icon: "book-open",
		effect: { type: "grant", amount: 200 },
	},
	{
		id: "distress-beacon",
		deck: "subspace-transmission",
		title: "Distress Beacon",
		summary: "Collect 75 Cr",
		flavor: "Someone out there needs you to get home — and that is worth something.",
		icon: "radio-tower",
		effect: { type: "grant", amount: 75 },
	},
	{
		id: "satellite-telemetry",
		deck: "subspace-transmission",
		title: "Satellite Telemetry",
		summary: "Collect 65 Cr",
		flavor: "A data capsule, bought and sold at a markup.",
		icon: "satellite",
		effect: { type: "grant", amount: 65 },
	},
	{
		id: "orbital-burn",
		deck: "subspace-transmission",
		title: "Orbital Burn",
		summary: "Pay 40 Cr",
		flavor: "Fuel the re-entry.",
		icon: "flame",
		effect: { type: "pay", amount: 40 },
	},
	{
		id: "ship-tune-up",
		deck: "subspace-transmission",
		title: "Ship Tune-Up",
		summary: "Pay 25 Cr",
		flavor: "A full service. No exceptions.",
		icon: "hammer",
		effect: { type: "pay", amount: 25 },
	},
	{
		id: "salvage-sweep",
		deck: "subspace-transmission",
		title: "Salvage Sweep",
		summary: "Collect 60 Cr per Starbase owned",
		flavor: "Every starbase worth its bolts.",
		icon: "ship-cargo",
		effect: { type: "grantPerStarbase", amount: 60 },
	},
	{
		id: "antenna-array",
		deck: "subspace-transmission",
		title: "Antenna Array",
		summary: "Collect 35 Cr per Warp Gate owned",
		flavor: "Every warp gate broadcasts a little home.",
		icon: "antenna",
		effect: { type: "grantPerGalaxy", amount: 35 },
	},
	{
		id: "zero-g-recycler",
		deck: "subspace-transmission",
		title: "Zero-G Recycler",
		summary: "Collect 30 Cr per Outpost owned",
		flavor: "Every outpost, a foundry.",
		icon: "factory",
		effect: { type: "grantPerOutpost", amount: 30 },
	},
	{
		id: "supply-drop",
		deck: "subspace-transmission",
		title: "Supply Drop",
		summary: "Collect 20 Cr per Planet/Moon owned",
		flavor: "Fresh reserves, dropped over your own territory.",
		icon: "package-open",
		effect: { type: "grantPerProperty", amount: 20 },
	},
];

/** All cards in catalog order, keyed by id. */
export const CARD_BY_ID: Readonly<Record<string, CardDef>> = Object.fromEntries(
	[...COSMIC_ANOMALY_CARDS, ...SUBSPACE_TRANSMISSION_CARDS].map((card) => [card.id, card]),
);

/** Cards from a given deck (identity preserved). */
export function cardsFor(deck: DeckName): readonly CardDef[] {
	return deck === "cosmic-anomaly" ? COSMIC_ANOMALY_CARDS : SUBSPACE_TRANSMISSION_CARDS;
}

/** Fisher–Yates shuffle, non-mutating. */
export function shuffleDeck<T>(cards: readonly T[], rng: Rng): T[] {
	const result = [...cards];
	for (let i = result.length - 1; i > 0; i--) {
		const j = Math.floor(rng() * (i + 1));
		[result[i], result[j]] = [result[j], result[i]];
	}
	return result;
}

/** Build both decks shuffled and ready to draw. */
export function initDecks(rng: Rng): Record<DeckName, DeckState> {
	return {
		"cosmic-anomaly": {
			name: "cosmic-anomaly",
			deck: shuffleDeck(COSMIC_ANOMALY_CARDS, rng),
			discard: [],
		},
		"subspace-transmission": {
			name: "subspace-transmission",
			deck: shuffleDeck(SUBSPACE_TRANSMISSION_CARDS, rng),
			discard: [],
		},
	};
}

/**
 * Draw the top card from a deck. The card is removed from the deck; kept cards
 * are NOT added to the discard pile (they live in the ship's hold), while all
 * other cards go to the discard pile. When the deck runs out, the discard
 * pile is shuffled and becomes the new deck — so no card repeats until every
 * card in the deck has been drawn exactly once.
 *
 * Returns `card: null` only when the deck and its discard pile are both empty
 * (every copy of every card is outstanding).
 */
export function drawCard(deck: DeckState, rng: Rng): { card: CardDef | null; deck: DeckState } {
	const remaining = [...deck.deck];
	const discard = [...deck.discard];
	if (remaining.length === 0) {
		if (discard.length === 0) return { card: null, deck: { name: deck.name, deck: [], discard } };
		return drawCardOnce(shuffleDeck(discard, rng), [], deck.name);
	}
	return drawCardOnce(remaining, discard, deck.name);
}

function drawCardOnce(
	remaining: CardDef[],
	discard: CardDef[],
	name: DeckName,
): { card: CardDef | null; deck: DeckState } {
	const card = remaining.pop();
	if (!card) return { card: null, deck: { name, deck: remaining, discard } };
	const newDiscard = card.effect.type === "keep" ? discard : [...discard, card];
	return { card, deck: { name, deck: remaining, discard: newDiscard } };
}
