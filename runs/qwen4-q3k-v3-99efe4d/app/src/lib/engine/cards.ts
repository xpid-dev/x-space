import type { GameEvent, TransitionResult } from "./events";
import type {
	CardDef,
	CardId,
	DeckKind,
	DeckState,
	DecksState,
	GameState,
	Player,
	Rng,
} from "./types";

/**
 * The two interstellar card decks. Pure TypeScript: shuffled, non-repeating
 * draw piles with discard/reshuffle cycling. Kept cards (Escape Thrusters)
 * leave the cycle entirely at draw time and are consumed at the Black Hole —
 * the effect *application* itself lives in `game.ts` (it needs the movement
 * and economy helpers), so this module owns only deck mechanics and the card
 * registry.
 */

const anomaly = (id: CardId, title: string, text: string, effect: CardDef["effect"]): CardDef => ({
	id,
	deck: "anomaly",
	title,
	text,
	effect,
});

const transmission = (
	id: CardId,
	title: string,
	text: string,
	effect: CardDef["effect"],
): CardDef => ({ id, deck: "transmission", title, text, effect });

/**
 * Cosmic Anomaly — high-variance events. 13 cards: gravity wells, flares,
 * jumps, drifts, and one quiet sky where nothing happens.
 */
export const ANOMALY_CARDS: readonly CardDef[] = [
	anomaly("gravity-surge", "Gravity Surge", "Pulled directly into the Black Hole's grip.", {
		kind: "move-to",
		index: 14,
	}),
	anomaly(
		"solar-flare",
		"Solar Flare",
		"Radiation scorches every installation: pay 25 CR per upgrade tier you control.",
		{
			kind: "pay-per-tier",
			amount: 25,
		},
	),
	anomaly("hyperjump", "Hyperjump", "Engage the experimental drive — flung straight to The Moon.", {
		kind: "move-to",
		index: 27,
	}),
	anomaly("comet-ride", "Comet Ride", "Ride a comet's tail 8 spaces forward.", {
		kind: "move-by",
		steps: 8,
	}),
	anomaly("ion-storm", "Ion Storm", "Buffed 3 spaces backward by the charged wind.", {
		kind: "move-by",
		steps: -3,
	}),
	anomaly(
		"micrometeorites",
		"Micrometeorite Swarm",
		"Hull pockmarked — pay 60 CR for patching foam.",
		{
			kind: "credit",
			amount: -60,
		},
	),
	anomaly(
		"radiation-leak",
		"Radiation Leak",
		"Shielding failure — pay 100 CR for decontamination.",
		{
			kind: "credit",
			amount: -100,
		},
	),
	anomaly("stardust-windfall", "Stardust Windfall", "Scoop 120 CR of rare interstellar dust.", {
		kind: "credit",
		amount: 120,
	}),
	anomaly("wormhole-rift", "Wormhole Rift", "A unstable rift flings you to Wormhole Alpha.", {
		kind: "move-to",
		index: 7,
	}),
	anomaly("solar-sail", "Solar Sail", "Catch the light — glide 5 spaces forward.", {
		kind: "move-by",
		steps: 5,
	}),
	anomaly(
		"pirate-tithe",
		"Pirate Tithe",
		"Rivals pay 20 CR each for safe passage through your sector.",
		{
			kind: "tithe",
			amount: 20,
		},
	),
	anomaly("quasar-backwash", "Quasar Backwash", "Blasted 6 spaces backward by the jet.", {
		kind: "move-by",
		steps: -6,
	}),
	anomaly("quiet-skies", "Quiet Skies", "For one breath the cosmos is still. Nothing happens.", {
		kind: "none",
	}),
];

/**
 * Subspace Transmission — economy & utility events. 13 cards: dividends,
 * repair bills, supply drops, two keepable Escape Thrusters, and dead air.
 */
export const TRANSMISSION_CARDS: readonly CardDef[] = [
	transmission("mining-dividend", "Mining Dividend", "The belt strike pays off: collect 100 CR.", {
		kind: "credit",
		amount: 100,
	}),
	transmission(
		"escape-thrusters-a",
		"Escape Thrusters",
		"Keep this card — it burns automatically to exit the Black Hole free.",
		{
			kind: "keep",
		},
	),
	transmission(
		"escape-thrusters-b",
		"Escape Thrusters",
		"Keep this card — it burns automatically to exit the Black Hole free.",
		{
			kind: "keep",
		},
	),
	transmission("hull-repair", "Hull Repair", "Dry-dock fees — pay 50 CR.", {
		kind: "credit",
		amount: -50,
	}),
	transmission("research-grant", "Research Grant", "The Academy funds your telemetry: +75 CR.", {
		kind: "credit",
		amount: 75,
	}),
	transmission("fuel-subsidy", "Fuel Subsidy", "Depot rebate on your last burn: +50 CR.", {
		kind: "credit",
		amount: 50,
	}),
	transmission("salvage-sale", "Salvage Sale", "Sell recovered plating: +60 CR.", {
		kind: "credit",
		amount: 60,
	}),
	transmission("trade-convoy", "Trade Convoy", "Escort duty pays 80 CR.", {
		kind: "credit",
		amount: 80,
	}),
	transmission("insurance-payout", "Insurance Payout", "Your policy matures: +90 CR.", {
		kind: "credit",
		amount: 90,
	}),
	transmission("relay-beacon", "Relay Beacon", "Hop the comm relay 4 spaces forward.", {
		kind: "move-by",
		steps: 4,
	}),
	transmission("gravity-assist", "Gravity Assist", "Slingshot a planet — 6 spaces forward.", {
		kind: "move-by",
		steps: 6,
	}),
	transmission("customs-inspection", "Customs Inspection", "Dock fees and fines — pay 30 CR.", {
		kind: "credit",
		amount: -30,
	}),
	transmission("dead-air", "Dead Air", "The subspace band crackles with static. Nothing happens.", {
		kind: "none",
	}),
];

/** Every card in the game, keyed by id. */
export const CARDS: Readonly<Record<CardId, CardDef>> = Object.fromEntries(
	[...ANOMALY_CARDS, ...TRANSMISSION_CARDS].map((card) => [card.id, card]),
);

/** Card ids belonging to each deck, in registry order. */
export const DECK_IDS: Readonly<Record<DeckKind, readonly CardId[]>> = {
	anomaly: ANOMALY_CARDS.map((c) => c.id),
	transmission: TRANSMISSION_CARDS.map((c) => c.id),
};

/**
 * Fisher–Yates shuffle — in-place on a copy, deterministic under the injected
 * rng. Used for deck construction, reshuffles, and Quick Start deals.
 */
export function shuffle<T>(items: readonly T[], rng: Rng = Math.random): T[] {
	const out = items.slice();
	for (let i = out.length - 1; i > 0; i--) {
		const j = Math.floor(rng() * (i + 1));
		const tmp = out[i] as T;
		out[i] = out[j] as T;
		out[j] = tmp;
	}
	return out;
}

/** Builds one shuffled deck: full draw pile, empty discard pile. */
export function createDeck(ids: readonly CardId[], rng: Rng = Math.random): DeckState {
	return { drawPile: shuffle(ids, rng), discardPile: [] };
}

/** Builds both decks from a single injected rng stream. */
export function createDecks(rng: Rng = Math.random): DecksState {
	return {
		anomaly: createDeck(DECK_IDS.anomaly, rng),
		transmission: createDeck(DECK_IDS.transmission, rng),
	};
}

/** Result of a draw: settled state, events, and the drawn card (null if exhausted). */
export interface DrawResult extends TransitionResult {
	readonly cardId: CardId | null;
}

/**
 * Draws the top card of `deck`, moving it to the discard pile — or, for
 * Escape Thrusters, straight into the drawer's kept cards (it never re-enters
 * the cycle). When the draw pile is empty the discard pile is copied and
 * reshuffled, so no card repeats within a cycle. `forced` is a test seam: the
 * given id is moved to the top of the pile when it belongs to this deck and
 * is still in the draw pile.
 */
export function drawCard(
	state: GameState,
	deck: DeckKind,
	rng: Rng = Math.random,
	forced?: CardId,
): DrawResult {
	const current = state.decks[deck];
	let drawPile = current.drawPile.slice();
	let discardPile = current.discardPile.slice();

	if (drawPile.length === 0) {
		if (discardPile.length === 0) return { state, events: [], cardId: null };
		drawPile = shuffle(discardPile, rng);
		discardPile = [];
	}

	if (forced !== undefined) {
		const at = drawPile.indexOf(forced);
		if (at > 0) {
			drawPile = [forced, ...drawPile.slice(0, at), ...drawPile.slice(at + 1)];
		}
	}

	const cardId = drawPile[0] as CardId;
	drawPile = drawPile.slice(1);
	const def = CARDS[cardId];
	const drawer = state.players[state.currentPlayerIndex] as Player;
	const decks: DecksState = { ...state.decks, [deck]: { drawPile, discardPile } };
	const events: GameEvent[] = [{ kind: "card-drawn", playerId: drawer.id, deck, cardId }];

	if (def?.effect.kind === "keep") {
		// Escape Thrusters leave the deck cycle at draw time.
		const players = state.players.map((p) =>
			p.id === drawer.id ? { ...p, keptCards: [...p.keptCards, cardId] } : p,
		);
		return { state: { ...state, players, decks }, events, cardId };
	}

	discardPile = [...discardPile, cardId];
	return {
		state: { ...state, decks: { ...state.decks, [deck]: { drawPile, discardPile } } },
		events,
		cardId,
	};
}
