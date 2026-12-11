/**
 * Interstellar card decks: Cosmic Anomaly & Subspace Transmission.
 * Pure TypeScript — no Svelte or DOM imports allowed in `src/lib/engine/`.
 *
 * Decks are shuffled, non-repeating draw piles: a card is drawn only after
 * every other card in the deck has been drawn, and the discard pile is
 * reshuffled back into the draw pile once the deck runs dry.
 */

import { BOARD } from "./board";
import type { DeckId, DeckState } from "./types";

/** A function producing pseudo-random numbers in [0, 1). */
export type Rng = () => number;

/** Default non-deterministic RNG used by the UI. */
export const randomRng: Rng = Math.random;

/**
 * Declarative description of what a card does when drawn. The headless
 * engine (`game.ts`) interprets these effects deterministically.
 */
export type CardEffect =
	/** Collect credits from the Bank. */
	| { type: "collect"; amount: number }
	/** Collect `amount` credits from the Bank for each Galaxy owned. */
	| { type: "collectPerGalaxy"; amount: number }
	/** Collect `amount` credits from the Bank for each Outpost owned. */
	| { type: "collectPerOutpost"; amount: number }
	/** Collect `amount` credits from every non-bankrupt opponent. */
	| { type: "collectFromEachOpponent"; amount: number }
	/** Pay `amount` credits to the Bank. */
	| { type: "pay"; amount: number }
	/** Pay `amount` credits to the Bank for each Outpost owned. */
	| { type: "payPerOutpost"; amount: number }
	/** Pay half of current credits (rounded down) to the Bank. */
	| { type: "payHalfCredits" }
	/** Pay `amount` credits to every non-bankrupt opponent. */
	| { type: "payEachOpponent"; amount: number }
	/** Move to an absolute board index (Earth grant applies on wrap). */
	| { type: "moveTo"; target: number }
	/** Advance forward by `steps` spaces (Earth grant applies on wrap). */
	| { type: "advance"; steps: number }
	/** Retreat backward by `steps` spaces (no Earth grant). */
	| { type: "moveBack"; steps: number }
	/** Advance to the nearest unowned planet/moon/Galaxy and claim chance. */
	| { type: "moveToNearestUnowned" }
	/** Keep this card in hand (e.g. Escape Thrusters). */
	| { type: "keepCard" };

/** A single card definition. */
export interface Card {
	readonly id: string;
	readonly deck: DeckId;
	readonly name: string;
	/** Icon key resolved to a Lucide icon by the UI layer. */
	readonly icon: string;
	/** Short human-readable summary of the effect (dialog copy). */
	readonly summary: string;
	readonly effect: CardEffect;
}

/** Board indices referenced by card effects. */
const EARTH = 0;
const ANDROMEDA = 3;
const SOMBRERO = 17;
const ORBITAL_GATEWAY = 26;
const THE_MOON = 27;
const BLACK_HOLE = 14;

/** The 14 Cosmic Anomaly cards — high-variance, mostly hostile events. */
export const ANOMALY_CARDS: readonly Card[] = [
	{
		id: "gravity-surge",
		deck: "anomaly",
		name: "Gravity Surge",
		icon: "tornado",
		summary: "Pulled directly into the Black Hole — your ship is trapped in the Event Horizon.",
		effect: { type: "moveTo", target: BLACK_HOLE },
	},
	{
		id: "solar-flare",
		deck: "anomaly",
		name: "Solar Flare",
		icon: "sun",
		summary: "Radiation damage: pay 25¢ to the Bank for every Outpost you own.",
		effect: { type: "payPerOutpost", amount: 25 },
	},
	{
		id: "hyperjump",
		deck: "anomaly",
		name: "Hyperjump",
		icon: "rocket",
		summary: "Emergency hyperjump to The Moon — collect the Mission Grant if you pass Earth.",
		effect: { type: "moveTo", target: THE_MOON },
	},
	{
		id: "asteroid-field",
		deck: "anomaly",
		name: "Asteroid Field",
		icon: "zap",
		summary: "Hull scarring from micrometeors — pay 75¢ in repair costs.",
		effect: { type: "pay", amount: 75 },
	},
	{
		id: "dark-matter-wake",
		deck: "anomaly",
		name: "Dark Matter Wake",
		icon: "orbit",
		summary: "Turbulence pushes your ship back 3 spaces. Resolve the new landing space.",
		effect: { type: "moveBack", steps: 3 },
	},
	{
		id: "rogue-comet",
		deck: "anomaly",
		name: "Rogue Comet",
		icon: "galaxy",
		summary: "Ride the comet's tail forward 10 spaces — collect the grant if you pass Earth.",
		effect: { type: "advance", steps: 10 },
	},
	{
		id: "supernova-shockwave",
		deck: "anomaly",
		name: "Supernova Shockwave",
		icon: "flame",
		summary: "A nearby star goes critical — pay 100¢ in shielding costs.",
		effect: { type: "pay", amount: 100 },
	},
	{
		id: "magnetar-pulse",
		deck: "anomaly",
		name: "Magnetar Pulse",
		icon: "zap",
		summary: "The pulse fries your cargo scanners — pay half your credits (rounded down).",
		effect: { type: "payHalfCredits" },
	},
	{
		id: "pirate-raid",
		deck: "anomaly",
		name: "Pirate Freighter Raid",
		icon: "users",
		summary: "Space pirates skim 50¢ from you and pay 50¢ to every opponent.",
		effect: { type: "payEachOpponent", amount: 50 },
	},
	{
		id: "gravitational-lens",
		deck: "anomaly",
		name: "Gravitational Lens",
		icon: "sparkles",
		summary: "Bent spacetime slingshots your ship to Andromeda Galaxy.",
		effect: { type: "moveTo", target: ANDROMEDA },
	},
	{
		id: "solar-sail-tear",
		deck: "anomaly",
		name: "Solar Sail Tear",
		icon: "wind",
		summary: "Your solar sail shreds — drift back 5 spaces.",
		effect: { type: "moveBack", steps: 5 },
	},
	{
		id: "emergency-recall",
		deck: "anomaly",
		name: "Emergency Recall",
		icon: "undo-2",
		summary: "Fleet Command recalls your ship to Earth — collect the Mission Grant.",
		effect: { type: "moveTo", target: EARTH },
	},
	{
		id: "lucky-nebula",
		deck: "anomaly",
		name: "Lucky Nebula",
		icon: "gift",
		summary: "A rare stable pocket of spacetime pays out 60¢ in salvage.",
		effect: { type: "collect", amount: 60 },
	},
	{
		id: "twin-quasars",
		deck: "anomaly",
		name: "Twin Quasars",
		icon: "satellite",
		summary: "Quasar beacon locks onto the Sombrero Galaxy — travel there at once.",
		effect: { type: "moveTo", target: SOMBRERO },
	},
];

/** The 14 Subspace Transmission cards — economy & utility events. */
export const TRANSMISSION_CARDS: readonly Card[] = [
	{
		id: "mining-dividend",
		deck: "transmission",
		name: "Mining Dividend",
		icon: "coins",
		summary: "Asteroid belt yields come in — collect 100¢ from the Bank.",
		effect: { type: "collect", amount: 100 },
	},
	{
		id: "escape-thrusters",
		deck: "transmission",
		name: "Escape Thrusters",
		icon: "flame",
		summary: "Keep this card. Play it while trapped to escape the Black Hole for free.",
		effect: { type: "keepCard" },
	},
	{
		id: "hull-repair",
		deck: "transmission",
		name: "Hull Repair",
		icon: "wrench",
		summary: "Mandatory drydock fees — pay 50¢ to the Bank.",
		effect: { type: "pay", amount: 50 },
	},
	{
		id: "science-grant",
		deck: "transmission",
		name: "Science Grant",
		icon: "sparkles",
		summary: "Research subsidies: collect 50¢ from the Bank for every Galaxy you own.",
		effect: { type: "collectPerGalaxy", amount: 50 },
	},
	{
		id: "trade-rebate",
		deck: "transmission",
		name: "Trade Federation Rebate",
		icon: "hand-coins",
		summary: "Collect 40¢ shipping tolls from every opponent.",
		effect: { type: "collectFromEachOpponent", amount: 40 },
	},
	{
		id: "salvage-rights",
		deck: "transmission",
		name: "Salvage Rights",
		icon: "gem",
		summary: "Fly to the nearest unclaimed world and attempt to claim it.",
		effect: { type: "moveToNearestUnowned" },
	},
	{
		id: "solar-wind-bonus",
		deck: "transmission",
		name: "Solar Wind Bonus",
		icon: "wind",
		summary: "Ride the charged particles home — collect 75¢ from the Bank.",
		effect: { type: "collect", amount: 75 },
	},
	{
		id: "colony-tax-refund",
		deck: "transmission",
		name: "Colony Tax Refund",
		icon: "banknote",
		summary: "A rare full refund from the Colonial Bureau — collect 200¢.",
		effect: { type: "collect", amount: 200 },
	},
	{
		id: "insurance-payout",
		deck: "transmission",
		name: "Asteroid Insurance Payout",
		icon: "shield",
		summary: "Your outpost insurers pay out 25¢ per Outpost you own.",
		effect: { type: "collectPerOutpost", amount: 25 },
	},
	{
		id: "relay-toll",
		deck: "transmission",
		name: "Subspace Relay Toll",
		icon: "radio",
		summary: "Transmission fees pile up — pay 40¢ to the Bank.",
		effect: { type: "pay", amount: 40 },
	},
	{
		id: "deep-space-survey",
		deck: "transmission",
		name: "Deep Space Survey",
		icon: "telescope",
		summary: "Chart new sector data — advance 6 spaces (grant if you pass Earth).",
		effect: { type: "advance", steps: 6 },
	},
	{
		id: "moon-shuttle",
		deck: "transmission",
		name: "Moon Shuttle",
		icon: "moon-star",
		summary: "The scheduled shuttle docks at the Orbital Gateway — travel there.",
		effect: { type: "moveTo", target: ORBITAL_GATEWAY },
	},
	{
		id: "refinery-payout",
		deck: "transmission",
		name: "Refinery Payout",
		icon: "battery-charging",
		summary: "Fuel reserves sell at a premium — collect 120¢ from the Bank.",
		effect: { type: "collect", amount: 120 },
	},
	{
		id: "repair-drones",
		deck: "transmission",
		name: "Repair Drone Discount",
		icon: "satellite-dish",
		summary: "Surplus drones auction off spare parts — collect 60¢ from the Bank.",
		effect: { type: "collect", amount: 60 },
	},
];

/** Every card definition keyed by its stable id. */
export const ALL_CARDS: readonly Card[] = [...ANOMALY_CARDS, ...TRANSMISSION_CARDS];

const CARDS_BY_ID: ReadonlyMap<string, Card> = new Map(ALL_CARDS.map((card) => [card.id, card]));

/** Fetch a card definition by id; throws for unknown ids. */
export function getCard(cardId: string): Card {
	const card = CARDS_BY_ID.get(cardId);
	if (!card) {
		throw new Error(`Unknown card id: ${cardId}.`);
	}
	return card;
}

/** All card ids belonging to a deck, in definition order. */
export function deckCardIds(deck: DeckId): string[] {
	return ALL_CARDS.filter((card) => card.deck === deck).map((card) => card.id);
}

/** Display names for the two decks (dialog & log copy). */
export const DECK_NAMES: Record<DeckId, string> = {
	anomaly: "Cosmic Anomaly",
	transmission: "Subspace Transmission",
};

/**
 * Fisher–Yates shuffle driven by the injected RNG. Returns a new array;
 * the input is never mutated.
 */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
	const result = [...items];
	for (let i = result.length - 1; i > 0; i--) {
		const j = Math.floor(rng() * (i + 1));
		[result[i], result[j]] = [result[j], result[i]];
	}
	return result;
}

/** Create a fresh shuffled deck state for the given deck. */
export function createDeckState(deck: DeckId, rng: Rng = randomRng): DeckState {
	return { drawPile: shuffle(deckCardIds(deck), rng), discardPile: [] };
}

export interface CardDraw {
	readonly cardId: string;
	/** The deck state after the draw (reshuffles first when the pile is dry). */
	readonly next: DeckState;
}

/**
 * Draw the next card id from a deck. When the draw pile is empty, the entire
 * discard pile is shuffled back in first, so no card ever repeats until the
 * whole deck has cycled.
 */
export function drawCard(deckState: DeckState, rng: Rng = randomRng): CardDraw {
	let drawPile = [...deckState.drawPile];
	const discardPile = [...deckState.discardPile];
	if (drawPile.length === 0) {
		if (discardPile.length === 0) {
			throw new Error("Cannot draw: the deck is empty (no draw or discard pile).");
		}
		drawPile = shuffle(discardPile, rng);
		discardPile.length = 0;
	}
	const cardId = drawPile.shift() as string;
	return { cardId, next: { drawPile, discardPile } };
}

/** File a drawn card into the deck's discard pile. */
export function discardCard(deckState: DeckState, cardId: string): DeckState {
	return {
		drawPile: [...deckState.drawPile],
		discardPile: [...deckState.discardPile, cardId],
	};
}

/** Sanity guard used by tests and `createGame`. */
export function assertDeckSizes(): void {
	for (const deck of ["anomaly", "transmission"] as const) {
		const size = deckCardIds(deck).length;
		if (size < 12 || size > 16) {
			throw new Error(`${DECK_NAMES[deck]} deck has ${String(size)} cards (need 12–16).`);
		}
	}
}

/** Board indices that are card spaces, for engine wiring. */
export const CARD_SPACE_INDICES: readonly number[] = BOARD.filter(
	(space) => space.kind === "card",
).map((space) => space.index);
