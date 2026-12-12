import type { CardDeck, DeckState } from "./types";

/** Cryptographically sourced [0, 1) values keep deck shuffles independent of dice RNG. */
export function randomUnit(): number {
	const source = globalThis.crypto;
	if (source?.getRandomValues) {
		const values = new Uint32Array(1);
		source.getRandomValues(values);
		return (values[0] ?? 0) / 4_294_967_296;
	}
	return Math.random();
}

/** Fisher–Yates shuffle driven by an injected RNG for deterministic tests. */
export function shuffleArray<T>(items: readonly T[], random: () => number = Math.random): T[] {
	const shuffled = [...items];
	for (let index = shuffled.length - 1; index > 0; index -= 1) {
		const swapIndex = Math.floor(random() * (index + 1));
		const value = shuffled[index] as T;
		shuffled[index] = shuffled[swapIndex] as T;
		shuffled[swapIndex] = value;
	}
	return shuffled;
}

export type CardEffect =
	| { readonly kind: "credit"; readonly amount: number }
	| { readonly kind: "credit-per-upgrade"; readonly amount: number }
	| { readonly kind: "credit-per-property"; readonly amount: number }
	| { readonly kind: "credit-per-galaxy"; readonly amount: number }
	| { readonly kind: "move-to"; readonly index: number }
	| { readonly kind: "move-steps"; readonly steps: number }
	| { readonly kind: "trap" }
	| { readonly kind: "keep-escape" };

export interface CardDefinition {
	readonly id: string;
	readonly deck: CardDeck;
	readonly title: string;
	readonly description: string;
	readonly effect: CardEffect;
}

/** Id used by the keepable Subspace Transmission card. */
export const ESCAPE_THRUSTERS_ID = "subspace-escape-thrusters";

/**
 * Cosmic Anomaly is the high-variance deck: gravity pulls, solar flares, and
 * sudden jumps across the orbital circuit.
 */
export const COSMIC_ANOMALY_CARDS: readonly CardDefinition[] = [
	{
		id: "cosmic-gravity-surge",
		deck: "cosmic-anomaly",
		title: "Gravity Surge",
		description:
			"The Black Hole's gravity well seizes your ship and drags it across the Event Horizon.",
		effect: { kind: "trap" },
	},
	{
		id: "cosmic-solar-flare",
		deck: "cosmic-anomaly",
		title: "Solar Flare",
		description: "Radiation scours every Outpost you own. Pay 25 CR per upgrade level.",
		effect: { kind: "credit-per-upgrade", amount: -25 },
	},
	{
		id: "cosmic-hyperjump",
		deck: "cosmic-anomaly",
		title: "Hyperjump",
		description: "A stable jump lane opens directly to the Moon. Advance to The Moon.",
		effect: { kind: "move-to", index: 27 },
	},
	{
		id: "cosmic-asteroid-field",
		deck: "cosmic-anomaly",
		title: "Asteroid Field",
		description: "Hull plating takes a beating. Pay 75 CR for emergency repairs.",
		effect: { kind: "credit", amount: -75 },
	},
	{
		id: "cosmic-quantum-echo",
		deck: "cosmic-anomaly",
		title: "Quantum Echo",
		description: "Every Warp Gate you control resonates. Collect 40 CR per Galaxy owned.",
		effect: { kind: "credit-per-galaxy", amount: 40 },
	},
	{
		id: "cosmic-meteor-shower",
		deck: "cosmic-anomaly",
		title: "Meteor Shower",
		description: "Debris scatters across your holdings. Pay 30 CR per sector you own.",
		effect: { kind: "credit-per-property", amount: -30 },
	},
	{
		id: "cosmic-ion-storm",
		deck: "cosmic-anomaly",
		title: "Ion Storm",
		description: "Navigation systems reboot and your ship drifts 3 sectors backward.",
		effect: { kind: "move-steps", steps: -3 },
	},
	{
		id: "cosmic-dark-matter",
		deck: "cosmic-anomaly",
		title: "Dark Matter Cache",
		description: "A hidden cache of exotic matter sells instantly. Collect 150 CR.",
		effect: { kind: "credit", amount: 150 },
	},
	{
		id: "cosmic-supernova",
		deck: "cosmic-anomaly",
		title: "Supernova Shockwave",
		description: "A stellar explosion rattles your treasury. Pay 100 CR.",
		effect: { kind: "credit", amount: -100 },
	},
	{
		id: "cosmic-singularity-slingshot",
		deck: "cosmic-anomaly",
		title: "Singularity Slingshot",
		description: "Gravity whips your ship forward 7 sectors.",
		effect: { kind: "move-steps", steps: 7 },
	},
	{
		id: "cosmic-wormhole-collapse",
		deck: "cosmic-anomaly",
		title: "Wormhole Collapse",
		description: "A failing gate dumps you at Wormhole Alpha.",
		effect: { kind: "move-to", index: 7 },
	},
	{
		id: "cosmic-orbital-decay",
		deck: "cosmic-anomaly",
		title: "Orbital Decay",
		description: "Course correction burns through your reserves. Pay 50 CR.",
		effect: { kind: "credit", amount: -50 },
	},
	{
		id: "cosmic-ray-burst",
		deck: "cosmic-anomaly",
		title: "Cosmic Ray Burst",
		description: "Sensors flirt with disaster but salvage valuable data. Collect 90 CR.",
		effect: { kind: "credit", amount: 90 },
	},
	{
		id: "cosmic-horizon-static",
		deck: "cosmic-anomaly",
		title: "Event Horizon Static",
		description: "A gravity ripple yanks your ship straight into the Black Hole.",
		effect: { kind: "trap" },
	},
];

/**
 * Subspace Transmission is the economy and utility deck, including the
 * keepable Escape Thrusters card.
 */
export const SUBSPACE_TRANSMISSION_CARDS: readonly CardDefinition[] = [
	{
		id: "subspace-mining-dividend",
		deck: "subspace-transmission",
		title: "Mining Dividend",
		description: "Belt refineries pay out a quarterly dividend. Collect 100 CR.",
		effect: { kind: "credit", amount: 100 },
	},
	{
		id: ESCAPE_THRUSTERS_ID,
		deck: "subspace-transmission",
		title: "Escape Thrusters",
		description: "Keep this card. Fire the thrusters to leave the Black Hole without paying fuel.",
		effect: { kind: "keep-escape" },
	},
	{
		id: "subspace-hull-repair",
		deck: "subspace-transmission",
		title: "Hull Repair",
		description: "Dock crews patch micro-fractures across the hull. Pay 50 CR.",
		effect: { kind: "credit", amount: -50 },
	},
	{
		id: "subspace-scientific-grant",
		deck: "subspace-transmission",
		title: "Scientific Grant",
		description: "A research consortium funds your voyage. Collect 75 CR.",
		effect: { kind: "credit", amount: 75 },
	},
	{
		id: "subspace-fuel-subsidy",
		deck: "subspace-transmission",
		title: "Fuel Subsidy",
		description: "Mission Control tops off your tanks. Collect 50 CR.",
		effect: { kind: "credit", amount: 50 },
	},
	{
		id: "subspace-cargo-sale",
		deck: "subspace-transmission",
		title: "Cargo Sale",
		description: "Unload surplus cargo at premium prices. Collect 35 CR per sector owned.",
		effect: { kind: "credit-per-property", amount: 35 },
	},
	{
		id: "subspace-docking-fees",
		deck: "subspace-transmission",
		title: "Docking Fees",
		description: "Port authority invoices every sector in your fleet. Pay 20 CR per sector owned.",
		effect: { kind: "credit-per-property", amount: -20 },
	},
	{
		id: "subspace-orbital-bonus",
		deck: "subspace-transmission",
		title: "Orbital Bonus",
		description: "Efficiency dividends flow from your upgrades. Collect 30 CR per upgrade level.",
		effect: { kind: "credit-per-upgrade", amount: 30 },
	},
	{
		id: "subspace-deep-space-survey",
		deck: "subspace-transmission",
		title: "Deep Space Survey",
		description: "Survey data licensed to the highest bidder. Collect 120 CR.",
		effect: { kind: "credit", amount: 120 },
	},
	{
		id: "subspace-relay-contract",
		deck: "subspace-transmission",
		title: "Relay Contract",
		description: "Your comms relay wins a government contract. Collect 60 CR.",
		effect: { kind: "credit", amount: 60 },
	},
	{
		id: "subspace-emergency-tax",
		deck: "subspace-transmission",
		title: "Emergency Tax",
		description: "The orbital assembly levies an emergency tariff. Pay 40 CR.",
		effect: { kind: "credit", amount: -40 },
	},
	{
		id: "subspace-salvage-run",
		deck: "subspace-transmission",
		title: "Salvage Run",
		description: "A derelict freighter yields valuable parts. Collect 90 CR.",
		effect: { kind: "credit", amount: 90 },
	},
	{
		id: "subspace-warp-gate-toll",
		deck: "subspace-transmission",
		title: "Warp Gate Toll",
		description: "Maintenance invoices arrive for every Warp Gate you own. Pay 50 CR per Galaxy.",
		effect: { kind: "credit-per-galaxy", amount: -50 },
	},
	{
		id: "subspace-supply-drop",
		deck: "subspace-transmission",
		title: "Supply Drop",
		description: "A friendly convoy resupplies your expedition. Collect 50 CR.",
		effect: { kind: "credit", amount: 50 },
	},
];

const CARDS_BY_DECK: Record<CardDeck, readonly CardDefinition[]> = {
	"cosmic-anomaly": COSMIC_ANOMALY_CARDS,
	"subspace-transmission": SUBSPACE_TRANSMISSION_CARDS,
};

const CARD_INDEX = new Map<string, CardDefinition>(
	[...COSMIC_ANOMALY_CARDS, ...SUBSPACE_TRANSMISSION_CARDS].map((card) => [card.id, card]),
);

export function getDeckCards(deck: CardDeck): readonly CardDefinition[] {
	return CARDS_BY_DECK[deck];
}

export function getCard(cardId: string): CardDefinition {
	const card = CARD_INDEX.get(cardId);
	if (!card) {
		throw new Error(`Unknown card id: ${cardId}`);
	}
	return card;
}

/** Fresh decks start in definition order and shuffle on the first draw. */
export function createDeckState(deck: CardDeck): DeckState {
	return {
		drawPile: getDeckCards(deck).map((card) => card.id),
		discardPile: [],
		shuffled: false,
	};
}

export function createDecks(): Record<CardDeck, DeckState> {
	return {
		"cosmic-anomaly": createDeckState("cosmic-anomaly"),
		"subspace-transmission": createDeckState("subspace-transmission"),
	};
}

export interface DrawResult {
	readonly card: CardDefinition;
	readonly deck: DeckState;
}

/**
 * Draw one card, shuffling the draw pile on first use and reshuffling the
 * discard pile once the draw pile is exhausted. Drawn cards move straight to
 * the discard pile unless the caller removes kept cards with
 * `removeFromDiscard`.
 */
export function drawFromDeck(
	deckState: DeckState,
	deck: CardDeck,
	random: () => number = randomUnit,
): DrawResult | null {
	let drawPile = deckState.shuffled
		? [...deckState.drawPile]
		: shuffleArray(deckState.drawPile, random);
	let discardPile = [...deckState.discardPile];

	if (drawPile.length === 0) {
		if (discardPile.length === 0) {
			return null;
		}
		drawPile = shuffleArray(discardPile, random);
		discardPile = [];
	}

	const cardId = drawPile.pop();
	if (!cardId) {
		return null;
	}
	discardPile.push(cardId);
	const card = getCard(cardId);
	if (card.deck !== deck) {
		throw new Error(`Card ${cardId} belongs to ${card.deck}, not ${deck}.`);
	}

	return {
		card,
		deck: { drawPile, discardPile, shuffled: true },
	};
}

/** Remove a retained card from the discard pile (used by Escape Thrusters). */
export function removeFromDiscard(deckState: DeckState, cardId: string): DeckState {
	return {
		drawPile: [...deckState.drawPile],
		discardPile: deckState.discardPile.filter((id) => id !== cardId),
		shuffled: deckState.shuffled,
	};
}

export function addToDiscard(deckState: DeckState, cardId: string): DeckState {
	return {
		drawPile: [...deckState.drawPile],
		discardPile: [...deckState.discardPile, cardId],
		shuffled: deckState.shuffled,
	};
}
