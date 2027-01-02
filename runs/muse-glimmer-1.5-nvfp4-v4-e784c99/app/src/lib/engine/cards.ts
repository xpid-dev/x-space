import { BLACK_HOLE_INDEX, spaceAt } from "./board";
import { ALL_CARDS, ANOMALY_CARDS, SUBSPACE_CARDS } from "./cardData";
import type { CardDef, CardEffect, DeckId, DeckState, GameState, Player } from "./types";

export { ALL_CARDS, ANOMALY_CARDS, SUBSPACE_CARDS } from "./cardData";

/** Fisher-Yates shuffle into a fresh array; deterministic given `rng`. */
export function shuffle<T>(items: readonly T[], rng: () => number): T[] {
	const out = [...items];
	for (let i = out.length - 1; i > 0; i -= 1) {
		const j = Math.floor(rng() * (i + 1));
		[out[i], out[j]] = [out[j] as T, out[i] as T];
	}
	return out;
}

/** Deterministic mulberry32 PRNG; seed it from dice when no rng is injected. */
export function seededRng(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a |= 0;
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

export function initialDeck(deck: DeckId, rng: () => number): DeckState {
	const defs = deck === "anomaly" ? ANOMALY_CARDS : SUBSPACE_CARDS;
	return {
		drawPile: shuffle(
			defs.map((c) => c.id),
			rng,
		),
		discardPile: [],
	};
}

export function cardById(id: string): CardDef {
	const card = ALL_CARDS.find((c) => c.id === id);
	if (!card) throw new RangeError(`Unknown card id: ${id}`);
	return card;
}

export function cardsForDeck(deck: DeckId): readonly CardDef[] {
	return deck === "anomaly" ? ANOMALY_CARDS : SUBSPACE_CARDS;
}

/**
 * Draw the top card (last element of drawPile). Reshuffles the discard pile
 * only when the draw pile is empty. Returns card null when both piles are
 * empty (e.g. the only remaining card is a held Escape Thrusters).
 * Phase-agnostic: the caller (landing resolution) enforces when a draw happens.
 */
export function drawCard(
	state: GameState,
	deck: DeckId,
	rng: () => number,
): { state: GameState; card: CardDef | null } {
	const current = state.decks[deck];
	let drawPile = current.drawPile;
	let discardPile = current.discardPile;
	if (drawPile.length === 0) {
		if (discardPile.length === 0) return { state, card: null };
		drawPile = shuffle(discardPile, rng);
		discardPile = [];
	}
	const id = drawPile[drawPile.length - 1] as string;
	return {
		state: {
			...state,
			decks: { ...state.decks, [deck]: { drawPile: drawPile.slice(0, -1), discardPile } },
		},
		card: cardById(id),
	};
}

function withPlayer(state: GameState, player: Player): GameState {
	return { ...state, players: state.players.map((p) => (p.id === player.id ? player : p)) };
}

/**
 * Consume held Escape Thrusters to dodge a Black Hole trap: return to Earth
 * (no grant), untrapped, and the thruster card returns to the discard pile.
 * Returns the (possibly unchanged) state and whether the save fired.
 */
export function saveWithThrusters(
	state: GameState,
	player: Player,
): { state: GameState; saved: boolean } {
	if (!player.hasEscapeThrusters) return { state, saved: false };
	const subspace = state.decks.subspace;
	const discardPile = subspace.discardPile.includes("escape-thrusters")
		? subspace.discardPile
		: [...subspace.discardPile, "escape-thrusters"];
	return {
		state: {
			...withPlayer(state, {
				...player,
				position: 0,
				hasEscapeThrusters: false,
				inBlackHole: false,
				blackHoleTurns: 0,
			}),
			decks: { ...state.decks, subspace: { ...subspace, discardPile } },
		},
		saved: true,
	};
}

function totalUpgradeLevels(state: GameState, playerId: string): number {
	let total = 0;
	for (const ownership of Object.values(state.ownership)) {
		if (ownership.ownerId === playerId) total += ownership.upgradeLevel;
	}
	return total;
}

/** Debt is not deducted when unaffordable; liquidation resolves after the card is acknowledged. */
function applyPayment(state: GameState, player: Player, amount: number): GameState {
	if (player.credits >= amount) {
		return withPlayer(state, { ...player, credits: player.credits - amount });
	}
	return {
		...state,
		phase: "awaitingCard",
		pendingAction: {
			kind: "liquidation",
			spaceIndex: player.position,
			amount,
			creditorId: null,
		},
	};
}

/** Place `player` at `dest`, trapping on the Black Hole unless thrusters save them. */
function placePlayer(state: GameState, player: Player, dest: number): GameState {
	const placed: Player = {
		...player,
		position: dest,
		inBlackHole: dest === BLACK_HOLE_INDEX,
		blackHoleTurns: dest === BLACK_HOLE_INDEX ? 0 : player.blackHoleTurns,
	};
	let next = withPlayer(state, placed);
	if (next.lastMove?.playerId === player.id) {
		next = {
			...next,
			lastMove: { ...next.lastMove, finalPosition: dest, trapped: placed.inBlackHole },
		};
	}
	if (placed.inBlackHole) {
		const saved = saveWithThrusters(next, placed);
		if (saved.saved) {
			next = saved.state;
			if (next.lastMove?.playerId === player.id) {
				next = { ...next, lastMove: { ...next.lastMove, finalPosition: 0, trapped: false } };
			}
		}
	}
	return next;
}

/**
 * Apply a drawn card's effect. The card must already have been removed from
 * the draw pile by drawCard; it lands in the discard pile here unless kept
 * (Escape Thrusters stays out of the cycle until consumed).
 * Always ends in awaitingCard with lastCardDraw set; an unaffordable payment
 * additionally queues a creditor-null liquidation that acknowledgeCard routes to.
 */
export function applyCard(state: GameState, card: CardDef): GameState {
	if (state.phase !== "awaitingRoll" && state.phase !== "awaitingEndTurn") return state;
	const player = state.players[state.currentPlayerIndex];
	if (!player) return state;
	const alreadyHeldThrusters = player.hasEscapeThrusters;
	let next: GameState = state;
	const effect: CardEffect = card.effect;
	switch (effect.type) {
		case "collect":
			next = withPlayer(state, { ...player, credits: player.credits + effect.amount });
			break;
		case "pay":
			next = applyPayment(state, player, effect.amount);
			break;
		case "payPerUpgradeLevel":
			next = applyPayment(state, player, effect.perLevel * totalUpgradeLevels(state, player.id));
			break;
		case "moveTo":
			next = placePlayer(state, player, effect.index);
			break;
		case "moveForward":
			next = placePlayer(state, player, (player.position + effect.steps) % 28);
			break;
		case "sendToBlackHole":
			next = placePlayer(state, player, BLACK_HOLE_INDEX);
			break;
		case "keepEscapeThrusters":
			next = withPlayer(state, { ...player, hasEscapeThrusters: true });
			break;
	}
	// Discard unless kept; a duplicate thruster draw while holding one is
	// discarded, not lost — no stacking.
	const deckState = next.decks[card.deck];
	const kept = effect.type === "keepEscapeThrusters" && !alreadyHeldThrusters;
	if (!kept && !deckState.discardPile.includes(card.id)) {
		next = {
			...next,
			decks: {
				...next.decks,
				[card.deck]: { ...deckState, discardPile: [...deckState.discardPile, card.id] },
			},
		};
	}
	return {
		...next,
		phase: "awaitingCard",
		lastCardDraw: { deck: card.deck, cardId: card.id, playerId: player.id },
		lastRent: null,
	};
}

/** Dismiss the card dialog: to liquidation if a card debt is pending, else end-of-turn. */
export function acknowledgeCard(state: GameState): GameState {
	if (state.phase !== "awaitingCard") return state;
	if (state.pendingAction?.kind === "liquidation") {
		return { ...state, phase: "awaitingLiquidation", lastCardDraw: null };
	}
	return { ...state, phase: "awaitingEndTurn", pendingAction: null, lastCardDraw: null };
}

/** Human-readable effect summary for Help / dialog copy, derived from the effect. */
export function effectSummary(effect: CardEffect): string {
	switch (effect.type) {
		case "collect":
			return `Collect ${effect.amount} CR`;
		case "pay":
			return `Pay ${effect.amount} CR`;
		case "payPerUpgradeLevel":
			return `Pay ${effect.perLevel} CR per Outpost level owned`;
		case "moveTo":
			return `Move to ${spaceAt(effect.index).name} (no grant, no chain)`;
		case "moveForward":
			return `Move forward ${effect.steps} sectors (no grant, no chain)`;
		case "sendToBlackHole":
			return "Sent to the Black Hole";
		case "keepEscapeThrusters":
			return "Keep: cancels the next Black Hole trap, free";
	}
}
