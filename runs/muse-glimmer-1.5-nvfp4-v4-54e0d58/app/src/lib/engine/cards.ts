import type { CardId, DeckId, DeckState } from "./types";

/**
 * Card effects are a discriminated union so every effect kind has exactly one
 * application path in card-effects.ts. Card `pay*` effects floor at 0 and
 * never bankrupt (the bank absorbs the shortfall) — unlike rent, which can
 * liquidate. `keep` cards go to the player's hand, never the discard pile.
 * Definition order matters only for the identity-shuffle E2E seam: the first
 * four cards in each deck are non-moving collect/pay cards.
 */
export type CardEffect =
	| { kind: "move-to"; index: number }
	| { kind: "move-forward"; steps: number }
	| { kind: "move-back"; steps: number }
	| { kind: "send-black-hole" }
	| { kind: "collect"; amount: number }
	| { kind: "pay"; amount: number }
	| { kind: "pay-per-outpost"; perOutpost: number }
	| { kind: "collect-from-each"; amount: number }
	| { kind: "keep"; held: "escape-thrusters" };

export interface CardDefinition {
	id: CardId;
	deck: DeckId;
	name: string;
	flavor: string;
	description: string;
	effect: CardEffect;
}

const cosmic = (
	id: string,
	name: string,
	flavor: string,
	description: string,
	effect: CardEffect,
): CardDefinition => ({
	id: `cosmic-anomaly:${id}`,
	deck: "cosmic-anomaly",
	name,
	flavor,
	description,
	effect,
});

const subspace = (
	id: string,
	name: string,
	flavor: string,
	description: string,
	effect: CardEffect,
): CardDefinition => ({
	id: `subspace:${id}`,
	deck: "subspace",
	name,
	flavor,
	description,
	effect,
});

export const COSMIC_CARDS: readonly CardDefinition[] = [
	cosmic("lucky-shower", "Lucky Meteor Shower", "A shower of golden debris.", "Collect 25 CR.", {
		kind: "collect",
		amount: 25,
	}),
	cosmic(
		"solar-tax",
		"Solar Tax",
		"The sun sends an invoice.",
		"Pay 25 CR. (Floored at 0; never bankrupts.)",
		{
			kind: "pay",
			amount: 25,
		},
	),
	cosmic("comet-bonus", "Comet Bonus", "A comet pays its toll in ore.", "Collect 50 CR.", {
		kind: "collect",
		amount: 50,
	}),
	cosmic(
		"meteor-dust",
		"Meteor Dust",
		"Sandblasted hull, fresh bill.",
		"Pay 25 CR. (Floored at 0; never bankrupts.)",
		{
			kind: "pay",
			amount: 25,
		},
	),
	cosmic(
		"gravity-surge",
		"Gravity Surge",
		"Pulled directly into the Black Hole.",
		"Go directly to the Black Hole. Escape as usual.",
		{
			kind: "send-black-hole",
		},
	),
	cosmic(
		"hyperjump",
		"Hyperjump",
		"Straight to the prime real estate.",
		"Advance to The Moon (space 27).",
		{
			kind: "move-to",
			index: 27,
		},
	),
	cosmic("slingshot", "Gravity Slingshot", "The planet throws you ahead.", "Advance 6 spaces.", {
		kind: "move-forward",
		steps: 6,
	}),
	cosmic(
		"backtrack",
		"Asteroid Backtrack",
		"Debris shunts you backward.",
		"Move back 8 spaces. No warp, no Earth payout.",
		{
			kind: "move-back",
			steps: 8,
		},
	),
	cosmic(
		"solar-flare",
		"Solar Flare",
		"Every outpost fries at once.",
		"Pay 25 CR per Outpost you own (a Starbase counts as 3). Floored at 0; never bankrupts.",
		{
			kind: "pay-per-outpost",
			perOutpost: 25,
		},
	),
	cosmic(
		"orbital-toll",
		"Orbital Toll",
		"The belt collects its due.",
		"Pay 75 CR. (Floored at 0; never bankrupts.)",
		{
			kind: "pay",
			amount: 75,
		},
	),
	cosmic(
		"wormhole-drift",
		"Wormhole Drift",
		"You tumble toward Alpha.",
		"Move to Wormhole Alpha (space 7) and warp to Wormhole Beta.",
		{
			kind: "move-to",
			index: 7,
		},
	),
	cosmic(
		"asteroid-windfall",
		"Asteroid Windfall",
		"Everyone tips the prospector.",
		"Collect 25 CR from each other active player (capped at what they have).",
		{
			kind: "collect-from-each",
			amount: 25,
		},
	),
	cosmic("golden-asteroid", "Golden Asteroid", "Solid luck, literally.", "Collect 150 CR.", {
		kind: "collect",
		amount: 150,
	}),
	cosmic(
		"deep-space-push",
		"Deep Space Push",
		"The void shoves you back.",
		"Move back 4 spaces. No warp, no Earth payout.",
		{
			kind: "move-back",
			steps: 4,
		},
	),
];

export const SUBSPACE_CARDS: readonly CardDefinition[] = [
	subspace("mining-dividend", "Mining Dividend", "The fleet's mines pay out.", "Collect 50 CR.", {
		kind: "collect",
		amount: 50,
	}),
	subspace(
		"hull-polish",
		"Hull Polish",
		"A routine refit.",
		"Pay 25 CR. (Floored at 0; never bankrupts.)",
		{
			kind: "pay",
			amount: 25,
		},
	),
	subspace("trade-windfall", "Trade Windfall", "A profitable rendezvous.", "Collect 25 CR.", {
		kind: "collect",
		amount: 25,
	}),
	subspace(
		"insurance-premium",
		"Insurance Premium",
		"Underwriting the void.",
		"Pay 25 CR. (Floored at 0; never bankrupts.)",
		{
			kind: "pay",
			amount: 25,
		},
	),
	subspace(
		"escape-thrusters",
		"Escape Thrusters",
		"Keep this card.",
		"Keep: use it to escape the Black Hole free, any time before you roll.",
		{
			kind: "keep",
			held: "escape-thrusters",
		},
	),
	subspace(
		"emergency-thrusters",
		"Emergency Thrusters",
		"A spare set, just in case.",
		"Keep: use it to escape the Black Hole free, any time before you roll.",
		{
			kind: "keep",
			held: "escape-thrusters",
		},
	),
	subspace(
		"warp-glitch",
		"Warp Glitch",
		"The buffer slips.",
		"Move back 3 spaces. No warp, no Earth payout.",
		{
			kind: "move-back",
			steps: 3,
		},
	),
	subspace(
		"hull-repair",
		"Hull Repair",
		"Patches cost credits.",
		"Pay 50 CR. (Floored at 0; never bankrupts.)",
		{
			kind: "pay",
			amount: 50,
		},
	),
	subspace("research-grant", "Research Grant", "Science pays the fleet.", "Collect 100 CR.", {
		kind: "collect",
		amount: 100,
	}),
	subspace(
		"subspace-bounty",
		"Subspace Bounty",
		"The fleet funds your prize.",
		"Collect 20 CR from each other active player (capped at what they have).",
		{
			kind: "collect-from-each",
			amount: 20,
		},
	),
	subspace("secret-stash", "Secret Stash", "Cached credits, found.", "Collect 75 CR.", {
		kind: "collect",
		amount: 75,
	}),
	subspace(
		"distress-call",
		"Distress Call",
		"You answer someone else's SOS.",
		"Pay 60 CR. (Floored at 0; never bankrupts.)",
		{
			kind: "pay",
			amount: 60,
		},
	),
	subspace("quantum-leap", "Quantum Leap", "Five spaces, one blink.", "Advance 5 spaces.", {
		kind: "move-forward",
		steps: 5,
	}),
	subspace(
		"subspace-shortcut",
		"Subspace Shortcut",
		"A shortcut to the first Galaxy.",
		"Move to Andromeda (space 3).",
		{
			kind: "move-to",
			index: 3,
		},
	),
];

export const ALL_CARDS: readonly CardDefinition[] = [...COSMIC_CARDS, ...SUBSPACE_CARDS];

export function getCardDefinition(id: CardId): CardDefinition {
	const def = ALL_CARDS.find((c) => c.id === id);
	if (!def) throw new Error(`Unknown card: ${id}`);
	return def;
}

export function shuffle<T>(items: readonly T[], rng: () => number): T[] {
	const result = [...items];
	for (let i = result.length - 1; i > 0; i -= 1) {
		const j = Math.floor(rng() * (i + 1));
		const a = result[i];
		const b = result[j];
		result[i] = b;
		result[j] = a;
	}
	return result;
}

export function createDecks(rng: () => number = Math.random): Record<DeckId, DeckState> {
	return {
		"cosmic-anomaly": {
			drawPile: shuffle(
				COSMIC_CARDS.map((c) => c.id),
				rng,
			),
			discardPile: [],
		},
		subspace: {
			drawPile: shuffle(
				SUBSPACE_CARDS.map((c) => c.id),
				rng,
			),
			discardPile: [],
		},
	};
}

/**
 * Draw the top card. When the draw pile is empty, the discard pile is
 * shuffled into a new draw pile (exactly one reshuffle) and cleared.
 * The caller decides whether the drawn card is discarded or kept, so
 * draw + discard + held always equals the deck size. Throws when both
 * piles are empty (all cards held).
 */
export function drawFromDeck(
	decks: Record<DeckId, DeckState>,
	deck: DeckId,
	rng: () => number,
): { decks: Record<DeckId, DeckState>; cardId: CardId } {
	const state = decks[deck];
	if (!state) throw new Error(`Unknown deck: ${deck}`);
	let drawPile = state.drawPile;
	let discardPile = state.discardPile;
	if (drawPile.length === 0) {
		if (discardPile.length === 0) {
			throw new Error(`Deck ${deck} is exhausted: every card is held`);
		}
		drawPile = shuffle(discardPile, rng);
		discardPile = [];
	}
	const cardId = drawPile[0];
	return {
		decks: {
			...decks,
			[deck]: { drawPile: drawPile.slice(1), discardPile },
		},
		cardId,
	};
}
