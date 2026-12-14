/**
 * Interstellar card decks: Cosmic Anomaly & Subspace Transmission.
 *
 * Pure data plus deterministic deck mechanics — Fisher–Yates shuffles and
 * draw/reshuffle piles driven by the serializable engine PRNG, so deck order
 * is reproducible from a seed and `GameState` stays JSON-serializable.
 *
 * Deck contract (Milestone 3):
 *  - Every deck shuffles at game start and never repeats a card until the
 *    draw pile is exhausted; the discard pile is then reshuffled back in.
 *  - A drawn card is filed to the discard when its effect *resolves* —
 *    keepable cards (Escape Thrusters) leave the deck entirely until played.
 *  - Effect application lives in `game.ts` (it needs log/ownership/movement);
 *    this module owns the tables, the piles, and shared copy generation.
 */
import { spaceAt } from "./board";
import { nextU32 } from "./rng";
import type { CardDeck, CardDef, DeckState, Decks } from "./types";

/**
 * Cosmic Anomaly — 14 high-variance events: gravity wells, solar flares,
 * hyperjumps, and windfalls. Danger leans heavy, but the swings are huge.
 */
export const COSMIC_ANOMALY_CARDS: readonly CardDef[] = [
	{
		id: 0,
		key: "gravity-surge",
		name: "Gravity Surge",
		flavor: "The void bends inward and claims your hull.",
		icon: "orbit",
		effect: { kind: "black-hole" },
	},
	{
		id: 1,
		key: "solar-flare",
		name: "Solar Flare",
		flavor: "A coronal lash sets your Outposts ablaze.",
		icon: "flame",
		effect: { kind: "pay-per-outpost", amount: 25 },
	},
	{
		id: 2,
		key: "hyperjump",
		name: "Hyperjump",
		flavor: "Spool the drives — the Moon is next.",
		icon: "zap",
		effect: { kind: "advance-to", space: 27 },
	},
	{
		id: 3,
		key: "micrometeorites",
		name: "Micrometeorite Swarm",
		flavor: "A hundred sandstorms at orbital velocity.",
		icon: "sparkles",
		effect: { kind: "pay", amount: 75 },
	},
	{
		id: 4,
		key: "radiation-storm",
		name: "Radiation Storm",
		flavor: "The heliosphere shoves you off course.",
		icon: "radiation",
		effect: { kind: "retreat", spaces: 3 },
	},
	{
		id: 5,
		key: "dark-matter-eddy",
		name: "Dark Matter Eddy",
		flavor: "Invisible mass taxes every rival — and you.",
		icon: "ghost",
		effect: { kind: "pay-each-rival", amount: 50 },
	},
	{
		id: 6,
		key: "solar-sail",
		name: "Solar Sail Bonus",
		flavor: "Ride the shockwave home with a bonus.",
		icon: "sun",
		effect: { kind: "collect", amount: 100 },
	},
	{
		id: 7,
		key: "stellar-drift",
		name: "Stellar Drift",
		flavor: "Slipstream currents carry you onward.",
		icon: "wind",
		effect: { kind: "advance", spaces: 4 },
	},
	{
		id: 8,
		key: "antimatter-cascade",
		name: "Antimatter Cascade",
		flavor: "Emergency shielding burns a fortune.",
		icon: "atom",
		effect: { kind: "pay", amount: 150 },
	},
	{
		id: 9,
		key: "comet-tailwind",
		name: "Comet Tailwind",
		flavor: "Surf the ion tail across the board.",
		icon: "cloud-lightning",
		effect: { kind: "advance", spaces: 6 },
	},
	{
		id: 10,
		key: "graviton-backwash",
		name: "Graviton Backwash",
		flavor: "Gravity drags you back the way you came.",
		icon: "magnet",
		effect: { kind: "retreat", spaces: 5 },
	},
	{
		id: 11,
		key: "quasar-beacon",
		name: "Quasar Beacon",
		flavor: "Harvest energy from every gate you hold.",
		icon: "radio-tower",
		effect: { kind: "collect-per-galaxy", amount: 50 },
	},
	{
		id: 12,
		key: "void-dividend",
		name: "Void Dividend",
		flavor: "A whisper from the deep pays off.",
		icon: "gem",
		effect: { kind: "collect", amount: 200 },
	},
	{
		id: 13,
		key: "supernova-shockwave",
		name: "Supernova Shockwave",
		flavor: "Shielding costs add up fast.",
		icon: "sun-medium",
		effect: { kind: "pay", amount: 100 },
	},
];

/**
 * Subspace Transmission — 14 economy and utility events: mining dividends,
 * repair bills, survey beacons, and the keepable Escape Thrusters.
 */
export const SUBSPACE_TRANSMISSION_CARDS: readonly CardDef[] = [
	{
		id: 0,
		key: "mining-dividend",
		name: "Mining Dividend",
		flavor: "The belt pays its workers.",
		icon: "coins",
		effect: { kind: "collect", amount: 100 },
	},
	{
		id: 1,
		key: "escape-thrusters",
		name: "Escape Thrusters",
		flavor: "Keep them for a dark moment.",
		icon: "rocket",
		effect: { kind: "keep" },
	},
	{
		id: 2,
		key: "hull-repair",
		name: "Hull Repair",
		flavor: "The orbital yard always collects.",
		icon: "wrench",
		effect: { kind: "pay", amount: 50 },
	},
	{
		id: 3,
		key: "science-grant",
		name: "Science Grant",
		flavor: "Research pays — per gate you hold.",
		icon: "telescope",
		effect: { kind: "collect-per-galaxy", amount: 50 },
	},
	{
		id: 4,
		key: "trade-convoy",
		name: "Trade Convoy",
		flavor: "A freighter arrives with goods to fence.",
		icon: "ship",
		effect: { kind: "collect", amount: 150 },
	},
	{
		id: 5,
		key: "solar-collectors",
		name: "Solar Collectors",
		flavor: "Your arrays feed the grid.",
		icon: "battery-charging",
		effect: { kind: "collect-per-outpost", amount: 25 },
	},
	{
		id: 6,
		key: "survey-beacon",
		name: "Survey Beacon",
		flavor: "Coordinates lock onto Orbital Gateway.",
		icon: "satellite-dish",
		effect: { kind: "advance-to", space: 26 },
	},
	{
		id: 7,
		key: "deep-space-relay",
		name: "Deep-Space Relay",
		flavor: "Bandwidth sold to the highest bidder.",
		icon: "waypoints",
		effect: { kind: "collect", amount: 75 },
	},
	{
		id: 8,
		key: "tariff-patrol",
		name: "Tariff Patrol",
		flavor: "Customs finds every unreported crate.",
		icon: "receipt",
		effect: { kind: "pay", amount: 75 },
	},
	{
		id: 9,
		key: "federation-relief",
		name: "Federation Relief",
		flavor: "A grant for the struggling frontier.",
		icon: "hand-coins",
		effect: { kind: "collect", amount: 200 },
	},
	{
		id: 10,
		key: "nav-boost",
		name: "Nav Boost",
		flavor: "A shortcut burns three spaces ahead.",
		icon: "navigation",
		effect: { kind: "advance", spaces: 3 },
	},
	{
		id: 11,
		key: "refinery-payout",
		name: "Refinery Payout",
		flavor: "Helium-3 futures come in.",
		icon: "gauge",
		effect: { kind: "collect", amount: 125 },
	},
	{
		id: 12,
		key: "maintenance-levy",
		name: "Maintenance Levy",
		flavor: "The registry collects its annual fee.",
		icon: "settings",
		effect: { kind: "pay", amount: 40 },
	},
	{
		id: 13,
		key: "salvage-drone",
		name: "Salvage Drone",
		flavor: "An old hulk, repossessed and stripped.",
		icon: "drone",
		effect: { kind: "collect", amount: 90 },
	},
];

/** Both deck tables, keyed by deck id. */
export const CARD_TABLES: Readonly<Record<CardDeck, readonly CardDef[]>> = {
	"cosmic-anomaly": COSMIC_ANOMALY_CARDS,
	"subspace-transmission": SUBSPACE_TRANSMISSION_CARDS,
};

/** The single keepable card in the game. */
export const ESCAPE_THRUSTERS_KEY = "escape-thrusters";

/** Index of Escape Thrusters inside the Subspace Transmission table. */
export function escapeThrusterId(): number {
	const found = SUBSPACE_TRANSMISSION_CARDS.findIndex((card) => card.key === ESCAPE_THRUSTERS_KEY);
	if (found === -1) throw new Error("Escape Thrusters is missing from its deck.");
	return found;
}

/**
 * Fisher–Yates shuffle over card ids using the engine PRNG. Returns the
 * shuffled ids plus the next RNG state — deterministic per seed, with no
 * module-level mutable state.
 */
export function shuffleIds(
	ids: readonly number[],
	rngState: number,
): { ids: number[]; rngState: number } {
	const out = ids.slice();
	let state = rngState;
	for (let i = out.length - 1; i > 0; i -= 1) {
		const { value, next } = nextU32(state);
		state = next;
		const j = value % (i + 1);
		const swap = out[i]!;
		out[i] = out[j]!;
		out[j] = swap;
	}
	return { ids: out, rngState: state };
}

/** Shuffle both decks for a fresh match; returns the piles and next RNG state. */
export function createDecks(rngState: number): { decks: Decks; rngState: number } {
	let state = rngState;
	const decks = {} as Record<CardDeck, DeckState>;
	for (const deck of Object.keys(CARD_TABLES) as CardDeck[]) {
		const all = CARD_TABLES[deck].map((card) => card.id);
		const shuffled = shuffleIds(all, state);
		state = shuffled.rngState;
		decks[deck] = { draw: shuffled.ids, discard: [] };
	}
	return { decks, rngState: state };
}

export interface DrawResult {
	readonly card: CardDef;
	readonly decks: Decks;
	/** Only present when a reshuffle advanced the PRNG. */
	readonly rngState?: number;
}

/**
 * Draw the next card from `deck`. The drawn card is NOT yet filed in the
 * discard — the caller files it when the effect resolves (keepable cards
 * leave the deck entirely). An exhausted draw pile reshuffles the discard.
 */
export function drawCard(decks: Decks, deck: CardDeck, rngState: number): DrawResult {
	const table = CARD_TABLES[deck];
	const pile = decks[deck].draw.slice();
	let discard = decks[deck].discard.slice();
	let state = rngState;
	let reshuffled = false;

	if (pile.length === 0) {
		if (discard.length === 0) {
			throw new Error(`The ${deck} deck has no cards left anywhere — every card is held.`);
		}
		const shuffled = shuffleIds(discard, state);
		state = shuffled.rngState;
		pile.push(...shuffled.ids);
		discard = [];
		reshuffled = true;
	}

	const id = pile.shift()!;
	const card = table[id];
	if (!card) throw new Error(`Corrupt ${deck} deck: no card with id ${id}.`);
	const next: Decks = { ...decks, [deck]: { draw: pile, discard } };
	return reshuffled ? { card, decks: next, rngState: state } : { card, decks: next };
}

/** File a resolved card back into its deck's discard pile. */
export function discardCard(decks: Decks, deck: CardDeck, id: number): Decks {
	const current = decks[deck];
	return { ...decks, [deck]: { draw: current.draw, discard: [...current.discard, id] } };
}

/**
 * E2E seam draw: pull a specific card out of the piles (draw first, then
 * discard) without touching the PRNG. Production flows never call this.
 */
export function drawForced(decks: Decks, deck: CardDeck, cardId: number): DrawResult {
	const table = CARD_TABLES[deck];
	const card = table[cardId];
	if (!card) throw new Error(`No ${deck} card with id ${cardId}.`);
	const current = decks[deck];
	const inDraw = current.draw.indexOf(cardId);
	const inDiscard = current.discard.indexOf(cardId);
	if (inDraw === -1 && inDiscard === -1) {
		throw new Error(`${card.name} is held by a player — it cannot be drawn.`);
	}
	const draw = inDraw === -1 ? current.draw : current.draw.filter((_, i) => i !== inDraw);
	const discard =
		inDiscard === -1 ? current.discard : current.discard.filter((_, i) => i !== inDiscard);
	return { card, decks: { ...decks, [deck]: { draw, discard } } };
}

/**
 * Human-readable effect summary — the single source for draw-dialog copy,
 * activity-log lines, and the Help screen's deck manifests, so the text
 * players read can never drift from the rules the engine applies.
 */
export function effectSummary(card: CardDef): string {
	const effect = card.effect;
	switch (effect.kind) {
		case "collect":
			return `Collect ${effect.amount} CR from the Bank.`;
		case "pay":
			return `Pay ${effect.amount} CR to the Bank.`;
		case "pay-per-outpost":
			return `Pay ${effect.amount} CR per Outpost you own — a Starbase counts as 3.`;
		case "pay-each-rival":
			return `Pay ${effect.amount} CR to every rival captain.`;
		case "collect-per-galaxy":
			return `Collect ${effect.amount} CR for each Warp Gate you control.`;
		case "collect-per-outpost":
			return `Collect ${effect.amount} CR per Outpost you own — a Starbase counts as 3.`;
		case "advance-to":
			return `Advance to ${spaceAt(effect.space).name}.`;
		case "advance":
			return `Advance ${effect.spaces} spaces forward — collect the Mission Grant if you pass Earth.`;
		case "retreat":
			return `Fall back ${effect.spaces} spaces — passing Earth backwards pays nothing.`;
		case "black-hole":
			return "Get pulled straight into the Black Hole.";
		case "keep":
			return "Keep this card. Play it while trapped in the Black Hole to escape free.";
	}
}
