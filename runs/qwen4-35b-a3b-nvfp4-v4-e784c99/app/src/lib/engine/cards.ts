/**
 * Interstellar card deck mechanics — shuffled, non-repeating draw piles with
 * discard reshuffle, plus the single pure effect interpreter
 * (docs/4-milestone-twists.md §1). Card data lives in cards-catalog.ts.
 *
 * Flow: landing on a card space opens phase "awaitingCard"; drawPendingCard
 * reveals one card as `pendingCard` (survives refresh); commitPendingCard
 * applies its effect exactly once and files it. Keepable cards leave the
 * pile entirely (never discarded).
 *
 * Documented two-way-door defaults:
 *  - Card movement never chains landing resolution (buy/rent/upgrade —
 *    wormhole precedent), but landing on the Black Hole via card movement
 *    still captures (docs/1-overview.md §2).
 *  - advance/advanceTo grant the Earth Mission Grant on pass-or-land;
 *    retreat and moveTo (gravity pulls) never grant.
 *  - Unaffordable fees open liquidation with creditorId null (the M2
 *    fuel-debt precedent — fees have no creditor).
 */
import { EARTH_GRANT_CR, getSpace } from "./board";
import { DECK_IDS, getCard, isCardId } from "./cards-catalog";
import { appendLog } from "./log";
import type {
	CardDeck,
	CardDef,
	DeckState,
	GameState,
	Player,
	TurnEvent,
	TurnOutcome,
} from "./types";

export { CARD_INDEX, CARDS } from "./cards-catalog";
export { DECK_IDS, getCard, isCardId };

/** Fisher–Yates shuffle driven by the injected rng (engine purity). */
export function shuffleIds(ids: readonly string[], rng: () => number): string[] {
	const pool = [...ids];
	const next: string[] = [];
	while (pool.length > 0) {
		const idx = Math.min(pool.length - 1, Math.max(0, Math.floor(rng() * pool.length)));
		const [picked] = pool.splice(idx, 1);
		if (picked === undefined) continue; // Unreachable: idx is always in range.
		next.push(picked);
	}
	return next;
}

/** Creates a shuffled draw pile for one deck. */
export function createDeck(ids: readonly string[], rng: () => number): DeckState {
	return { draw: shuffleIds(ids, rng), discard: [] };
}

export function createDecks(rng: () => number): Record<CardDeck, DeckState> {
	return {
		anomaly: createDeck(DECK_IDS.anomaly, rng),
		transmission: createDeck(DECK_IDS.transmission, rng),
	};
}

/**
 * Pops the top card, reshuffling the discard into the draw pile when the
 * draw empties (non-repeating until exhaustion).
 */
export function drawFromDeck(
	deck: DeckState,
	rng: () => number,
): { readonly cardId: string; readonly deck: DeckState; readonly reshuffled: boolean } {
	let draw = deck.draw;
	let discard = deck.discard;
	let reshuffled = false;
	if (draw.length === 0) {
		if (discard.length === 0) throw new Error("Card deck exhausted with an empty discard");
		draw = shuffleIds(discard, rng);
		discard = [];
		reshuffled = true;
	}
	const [cardId, ...rest] = draw;
	if (cardId === undefined || !isCardId(cardId)) {
		throw new Error("Card deck holds an unknown card id");
	}
	return { cardId, deck: { draw: rest, discard }, reshuffled };
}

function countOutposts(player: Player, state: GameState): number {
	let count = 0;
	for (const [key, holding] of Object.entries(state.ownership)) {
		if (holding.ownerId !== player.id) continue;
		if (getSpace(Number(key)).kind !== "property") continue;
		count += holding.outposts;
	}
	return count;
}

function countSectors(player: Player, state: GameState): number {
	let count = 0;
	for (const holding of Object.values(state.ownership)) {
		if (holding.ownerId === player.id) count += 1;
	}
	return count;
}

interface CardWork {
	readonly players: Player[];
	log: string[];
	events: TurnEvent[];
	/** Debt raised by an unaffordable fee (opens liquidation on commit). */
	debt: number | null;
}

/**
 * Moves a player and emits the choreography cue + Earth-grant rules.
 * `target` is the pre-wrap destination (>= 28 means Earth was crossed).
 */
function moveCardPlayer(
	player: Player,
	work: CardWork,
	to: number,
	target: number,
	mode: "steps" | "back" | "streak",
): void {
	const from = player.pos;
	player.pos = to;
	work.events.push({ type: "cardMove", from, to, mode });
	if (target >= 28 && target !== from) {
		player.credits += EARTH_GRANT_CR;
		work.events.push({ type: "earthGrant", amount: EARTH_GRANT_CR, via: "pass" });
		work.log.push(`Earth Flyby: +${EARTH_GRANT_CR} CR → ${player.name}`);
	}
	if (to === 14) {
		player.inBlackHole = true;
		player.blackHoleTurns = 0;
		work.events.push({ type: "capture", at: 14 });
		work.log.push(`Event Horizon lock — ${player.name} trapped`);
	}
}

/**
 * Applies a card's effect to the working state. Fees that cannot be covered
 * raise a creditor-less debt (liquidation gate) instead of going negative.
 * `base` supplies ownership for per-holding counts (unchanged by cards).
 */
export function applyCardEffect(
	card: CardDef,
	player: Player,
	work: CardWork,
	base: GameState,
): void {
	const effect = card.effect;
	switch (effect.kind) {
		case "moveTo":
			// Gravity pull: instant streak, never grants the Earth Mission Grant.
			moveCardPlayer(player, work, effect.tile, effect.tile, "streak");
			break;
		case "advanceTo": {
			const steps = (effect.tile - player.pos + 28) % 28;
			if (steps > 0) moveCardPlayer(player, work, effect.tile, player.pos + steps, "streak");
			break;
		}
		case "advance": {
			const target = player.pos + effect.steps;
			moveCardPlayer(player, work, target % 28, target, "steps");
			break;
		}
		case "retreat": {
			// Reversing past Earth never pays the grant (documented default).
			const to = (((player.pos - effect.steps) % 28) + 28) % 28;
			moveCardPlayer(player, work, to, player.pos - effect.steps, "back");
			break;
		}
		case "collect":
			player.credits += effect.amount;
			work.events.push({ type: "creditsChanged", delta: effect.amount, label: card.title });
			work.log.push(`${card.title}: +${effect.amount} CR → ${player.name}`);
			break;
		case "pay":
		case "payPerOutpost":
		case "payPerProperty": {
			const rate = effect.kind === "pay" ? effect.amount : effect.rate;
			const units =
				effect.kind === "pay"
					? 1
					: effect.kind === "payPerOutpost"
						? countOutposts(player, base)
						: countSectors(player, base);
			const amount = units * rate;
			if (units === 0 || amount === 0) {
				work.log.push(`${card.title}: nothing to charge — ${player.name} stands down`);
				break;
			}
			if (player.credits >= amount) {
				player.credits -= amount;
				work.events.push({ type: "creditsChanged", delta: -amount, label: card.title });
				work.log.push(`${card.title}: -${amount} CR — ${player.name}`);
			} else {
				work.debt = amount;
				work.log.push(`${card.title}: ${player.name} must raise ${amount} CR or liquidate`);
			}
			break;
		}
		case "keepThruster":
			player.escapeThrusters += 1;
			work.log.push(`${player.name} keeps ESCAPE THRUSTERS (${player.escapeThrusters} held)`);
			break;
	}
}

/** Draws the pending card for the awaitingCard phase (once per landing). */
export function drawPendingCard(state: GameState, rng: () => number): TurnOutcome {
	if (state.phase !== "awaitingCard") {
		throw new Error(`drawPendingCard called outside a card draw (${state.phase})`);
	}
	if (state.pendingCard !== null) {
		throw new Error("drawPendingCard called twice for one landing");
	}
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new Error("Game has no players");
	const space = getSpace(player.pos);
	if (space.kind !== "card") {
		throw new Error("drawPendingCard called off a card space");
	}
	const deckKey = space.deck;
	const drawn = drawFromDeck(state.decks[deckKey], rng);
	const card = getCard(drawn.cardId);
	const deckName = card.deck === "anomaly" ? "Cosmic Anomaly" : "Subspace Transmission";
	return {
		state: {
			...state,
			pendingCard: drawn.cardId,
			decks: { ...state.decks, [deckKey]: drawn.deck },
			log: appendLog(state.log, `${player.name} decodes a ${deckName} card`),
		},
		events: [{ type: "cardDrawn", deck: deckKey, card: drawn.cardId }],
	};
}

/**
 * Commits the revealed card: applies its effect exactly once, files it
 * (keepable cards leave the pile), and settles the phase — rolling, or
 * liquidation when a fee cannot be covered.
 */
export function commitPendingCard(state: GameState): TurnOutcome {
	if (state.phase !== "awaitingCard" || state.pendingCard === null) {
		throw new Error("commitPendingCard called without a revealed card");
	}
	const card = getCard(state.pendingCard);
	const players = state.players.map((p) => ({ ...p }));
	const player = players[state.currentPlayerIndex];
	if (!player) throw new Error("Game has no players");
	const work: CardWork = {
		players,
		log: [...state.log],
		events: [],
		debt: null,
	};
	applyCardEffect(card, player, work, state);
	// Keepable cards leave the pile entirely; the rest file to the discard.
	const filed: DeckState =
		card.effect.kind === "keepThruster"
			? state.decks[card.deck]
			: {
					draw: state.decks[card.deck].draw,
					discard: [...state.decks[card.deck].discard, card.id],
				};
	const feeDebt = work.debt;
	// A card move that lands the ship in the Black Hole opens the same escape
	// prompt the roll path uses — capture is never a decorative event.
	const captured = player.inBlackHole && player.pos === 14;
	return {
		state: {
			...state,
			players,
			decks: { ...state.decks, [card.deck]: filed },
			pendingCard: null,
			log: appendLog(work.log, ""),
			phase:
				feeDebt !== null ? "awaitingLiquidation" : captured ? "awaitingBlackHoleChoice" : "rolling",
			debt: feeDebt,
			creditorId: feeDebt !== null ? null : state.creditorId,
		},
		events: work.events,
	};
}
