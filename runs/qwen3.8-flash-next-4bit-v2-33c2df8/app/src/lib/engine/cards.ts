/**
 * The two interstellar card decks (Milestone 3): Cosmic Anomaly (high-variance
 * events) and Subspace Transmission (economy & utility). Pure data + deck
 * cycling — no Svelte, no DOM.
 *
 * Cycling contract (mirrors real Monopoly): each deck is a shuffled, non-
 * repeating draw stack. A drawn card joins the discard pile the moment it is
 * resolved (keepable cards sit in the crew's hand until spent, then discard).
 * When the draw stack empties, the discard pile reshuffles into it — so no
 * card repeats until the whole deck has cycled, then the cycle starts again.
 *
 * Documented two-way-door choices:
 * - Card payment effects (Pay/Pay-per-deed) drain to at most the crew's
 *   remaining credits; cards can never force bankruptcy (same cap philosophy
 *   as the fuel burn paid to escape the Event Horizon).
 * - Per-deed payouts are counted over EVERY deed the crew owns (planets,
 *   moons and warp gates, mortgaged or not) — easy to read, easy to verify.
 * - "Warp Echo"-style jumps land ON a warp gate, so the gate's chain-warp
 *   still fires: a jump to Beta keeps travelling to Alpha, past Earth, for
 *   the +200 ₡ Mission Grant, exactly like a dice landing on that gate.
 */

import { shuffle } from "./rng";
import type { CardDef, DeckId, Decks, Rng } from "./types";

/** Turns (one per crew) the Turn Limit modifier allows before the match is judged. */
export const TURN_LIMIT_ROUNDS = 20;

/* --------------------------------- the decks --------------------------------- */

/** Cosmic Anomaly — 14 high-variance events. */
export const ANOMALY_CARDS: readonly CardDef[] = [
	{
		id: "anom-gravity-surge",
		deck: "anomaly",
		name: "Gravity Surge",
		icon: "◉",
		text: "Gravity shear seizes the hull — pulled directly into the Black Hole (trapped).",
		effect: { kind: "jumpTo", space: 14 },
	},
	{
		id: "anom-solar-flare",
		deck: "anomaly",
		name: "Solar Flare",
		icon: "☀",
		text: "Solar flare scorches every deck — pay 25 ₡ per deed you own.",
		effect: { kind: "payPerDeed", credits: 25 },
	},
	{
		id: "anom-hyperjump",
		deck: "anomaly",
		name: "Hyperjump",
		icon: "⇗",
		text: "Hyperjump coils engaged — advance to The Moon (landing fees apply).",
		effect: { kind: "jumpTo", space: 27 },
	},
	{
		id: "anom-ion-storm",
		deck: "anomaly",
		name: "Ion Storm",
		icon: "≡",
		text: "An ion storm fries the helm — back 3 spaces.",
		effect: { kind: "back", steps: 3 },
	},
	{
		id: "anom-magnetar-drag",
		deck: "anomaly",
		name: "Magnetar Drag",
		icon: "◐",
		text: "A magnetar's drag grips the keel — back 2 spaces.",
		effect: { kind: "back", steps: 2 },
	},
	{
		id: "anom-slipstream",
		deck: "anomaly",
		name: "Slipstream Surge",
		icon: "≫",
		text: "Catch the slipstream — advance 4 spaces.",
		effect: { kind: "advance", steps: 4 },
	},
	{
		id: "anom-asteroid-field",
		deck: "anomaly",
		name: "Asteroid Field",
		icon: "✱",
		text: "Plough through an asteroid field — pay 80 ₡ for hull repairs.",
		effect: { kind: "pay", credits: 80 },
	},
	{
		id: "anom-salvage-dividend",
		deck: "anomaly",
		name: "Salvage Dividend",
		icon: "◈",
		text: "Intercept a derelict hauler — collect 120 ₡.",
		effect: { kind: "gain", credits: 120 },
	},
	{
		id: "anom-dark-matter-wake",
		deck: "anomaly",
		name: "Dark Matter Wake",
		icon: "◌",
		text: "Swing through an anomaly's wake — back 4 spaces.",
		effect: { kind: "back", steps: 4 },
	},
	{
		id: "anom-transit-echo",
		deck: "anomaly",
		name: "Transit Echo",
		icon: "⌾",
		text: "Echo the transit gate — advance to Wormhole Beta, and chain the warp onward to Alpha.",
		effect: { kind: "jumpTo", space: 21 },
	},
	{
		id: "anom-plasma-bloom",
		deck: "anomaly",
		name: "Plasma Bloom",
		icon: "✳",
		text: "A plasma bloom jump-starts your refineries — collect 15 ₡ per deed you own.",
		effect: { kind: "gainPerDeed", credits: 15 },
	},
	{
		id: "anom-earthfall-burn",
		deck: "anomaly",
		name: "Earthfall Burn",
		icon: "⊕",
		text: "Burn hard for the home world — advance to Earth (the Mission Grant pays).",
		effect: { kind: "jumpTo", space: 0 },
	},
	{
		id: "anom-warp-echo",
		deck: "anomaly",
		name: "Warp Echo",
		icon: "⟳",
		text: "Echo the inbound gate — advance to Wormhole Alpha, and chain the warp onward to Beta.",
		effect: { kind: "jumpTo", space: 7 },
	},
	{
		id: "anom-rogue-tractor",
		deck: "anomaly",
		name: "Rogue Tractor Beam",
		icon: "⌁",
		text: "A rogue tractor beam hauls you backward — back 5 spaces.",
		effect: { kind: "back", steps: 5 },
	},
];

/** Subspace Transmission — 14 economy & utility events (two keepable Escape Thrusters). */
export const TRANSMISSION_CARDS: readonly CardDef[] = [
	{
		id: "subs-mining-dividend",
		deck: "transmission",
		name: "Mining Dividend",
		icon: "◆",
		text: "Mining dividend from the belt syndicate — collect 100 ₡.",
		effect: { kind: "gain", credits: 100 },
	},
	{
		id: "subs-escape-thrusters-1",
		deck: "transmission",
		name: "Escape Thrusters",
		icon: "✈",
		text: "Keep in hand until spent — exit the Black Hole free, once.",
		effect: { kind: "keep" },
	},
	{
		id: "subs-escape-thrusters-2",
		deck: "transmission",
		name: "Escape Thrusters",
		icon: "✈",
		text: "Keep in hand until spent — exit the Black Hole free, once.",
		effect: { kind: "keep" },
	},
	{
		id: "subs-hull-repair",
		deck: "transmission",
		name: "Hull Repair",
		icon: "⬡",
		text: "Drydock slip — pay 50 ₡ for hull repair.",
		effect: { kind: "pay", credits: 50 },
	},
	{
		id: "subs-ore-freight",
		deck: "transmission",
		name: "Ore Freight",
		icon: "⊕",
		text: "Follow the ore-freight lane — advance to Earth (the Mission Grant pays).",
		effect: { kind: "jumpTo", space: 0 },
	},
	{
		id: "subs-orbital-burn",
		deck: "transmission",
		name: "Orbital Burn",
		icon: "≫",
		text: "Full-throttle intercept — advance 3 spaces.",
		effect: { kind: "advance", steps: 3 },
	},
	{
		id: "subs-fuel-dividend",
		deck: "transmission",
		name: "Fuel Dividend",
		icon: "◉",
		text: "Refuel every docked ship — collect 25 ₡ per deed you own.",
		effect: { kind: "gainPerDeed", credits: 25 },
	},
	{
		id: "subs-pirate-tax",
		deck: "transmission",
		name: "Pirate Tithe",
		icon: "☠",
		text: "Reavers levy the galactic tithe — pay 20 ₡ per deed you own.",
		effect: { kind: "payPerDeed", credits: 20 },
	},
	{
		id: "subs-docking-impound",
		deck: "transmission",
		name: "Docking Impound",
		icon: "◈",
		text: "Pay dock fees and impound — pay 120 ₡.",
		effect: { kind: "pay", credits: 120 },
	},
	{
		id: "subs-derelict-hauler",
		deck: "transmission",
		name: "Derelict Hauler",
		icon: "◇",
		text: "Salvage a derelict hauler — collect 40 ₡.",
		effect: { kind: "gain", credits: 40 },
	},
	{
		id: "subs-waystation-grant",
		deck: "transmission",
		name: "Waystation Grant",
		icon: "✚",
		text: "Claim the deep-space waystation grant — collect 50 ₡.",
		effect: { kind: "gain", credits: 50 },
	},
	{
		id: "subs-long-burn",
		deck: "transmission",
		name: "Long Burn",
		icon: "⋙",
		text: "Long intercept vector — advance 5 spaces.",
		effect: { kind: "advance", steps: 5 },
	},
	{
		id: "subs-distress-tax",
		deck: "transmission",
		name: "Distress Tax",
		icon: "✖",
		text: "Emergency levy — pay 75 ₡ to the space bank.",
		effect: { kind: "pay", credits: 75 },
	},
	{
		id: "subs-relay-shortcut",
		deck: "transmission",
		name: "Relay Shortcut",
		icon: "⟳",
		text: "Short-circuit through the relay gate — advance to Wormhole Alpha, and chain the warp onward to Beta.",
		effect: { kind: "jumpTo", space: 7 },
	},
];

/** Every card definition, indexed by id (state stores ids, never objects). */
export const CARD_BY_ID: Readonly<Record<string, CardDef>> = Object.freeze(
	Object.fromEntries([...ANOMALY_CARDS, ...TRANSMISSION_CARDS].map((c) => [c.id, c])),
);

/* --------------------------------- deck api --------------------------------- */

/** Fresh (shuffled) copy of both decks for a new match. */
export function createDecks(rng: Rng): Decks {
	return {
		anomaly: {
			draw: shuffle(
				ANOMALY_CARDS.map((c) => c.id),
				rng,
			),
			discard: [],
		},
		transmission: {
			draw: shuffle(
				TRANSMISSION_CARDS.map((c) => c.id),
				rng,
			),
			discard: [],
		},
	};
}

/**
 * Pop the top card of `deckId` (mutates the working clone). An empty draw
 * stack reshuffles the discard pile first — the deck never repeats mid-cycle
 * and never truly empties. Keepable cards stay OUT of the discard pile; the
 * holder keeps them in hand until they are spent (see `useEscapeThrusters`).
 */
export function takeTop(decks: Decks, deckId: DeckId, rng: Rng): CardDef | null {
	const pile = decks[deckId];
	if (pile.draw.length === 0) {
		if (pile.discard.length === 0) return null;
		pile.draw = shuffle(pile.discard, rng);
		pile.discard = [];
	}
	const id = pile.draw.shift();
	if (id === undefined) return null;
	const def = CARD_BY_ID[id];
	if (def === undefined) return null;
	if (def.effect.kind !== "keep") pile.discard.push(id);
	return def;
}

/** Return a spent keepable card (Escape Thrusters) to its deck's discard pile. */
export function returnToDiscard(decks: Decks, deckId: DeckId, cardId: string): void {
	decks[deckId].discard.push(cardId);
}

export function isKeepable(def: CardDef): boolean {
	return def.effect.kind === "keep";
}

export function deckLabel(deckId: DeckId): string {
	return deckId === "anomaly" ? "Cosmic Anomaly" : "Subspace Transmission";
}
