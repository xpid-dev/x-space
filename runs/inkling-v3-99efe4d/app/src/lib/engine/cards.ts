/**
 * Interstellar Card Decks — Cosmic Anomaly & Subspace Transmission.
 *
 * Pure TypeScript: no Svelte, no DOM, no Math.random (every draw consumes
 * the caller-supplied rng, never a hidden source).
 *
 * Deck rules (spec, docs/4-milestone-twists.md §1):
 *  - Decks are lazily shuffled on first draw (Fisher–Yates over a copy).
 *  - When the deck is exhausted, the discard pile reshuffles into the deck
 *    (lazily on the next draw), so every card recycles indefinitely.
 *  - The keepable Escape Thrusters card is never discarded: it grants a free
 *    Black Hole exit to the holder and is removed from the cycle permanently
 *    (lost if the holder goes bankrupt).
 *  - drawCard applies the card's effect atomically as part of the same
 *    GameState transition; `lastMove` is left untouched (the mover owns the
 *    animation/resolution contract) and `player.position` remains the
 *    source of truth for the ship's location.
 *
 * Static card definitions live in `card-defs.ts` (single source of truth);
 * they are re-exported here for existing consumers.
 */

import {
	BLACK_HOLE_INDEX,
	BOARD,
	BOARD_INDEX_MAP,
	BOARD_SIZE,
	EARTH_CREDITS,
	EARTH_INDEX,
} from "./board";
import { ANOMALY_CARDS, CARDS_BY_DECK, TRANSMISSION_CARDS } from "./card-defs";
import { isBlocked } from "./pending";
import type { Rng } from "./rng";
import type { CardDef, CardEffect, CardsState, DeckState, GameState } from "./types";

export { ANOMALY_CARDS, CARDS_BY_DECK, TRANSMISSION_CARDS } from "./card-defs";

/* ── State construction ── */

function createDeckState(deckLength: number): DeckState {
	return {
		deck: Array.from({ length: deckLength }, (_, i) => i),
		discard: [],
		shuffled: false,
	};
}

/** Canonical initial deck state (decks stay in canonical order until first draw). */
export function createCardsState(): CardsState {
	return {
		anomaly: createDeckState(ANOMALY_CARDS.length),
		transmission: createDeckState(TRANSMISSION_CARDS.length),
	};
}

/** Fisher–Yates over a copy — engine never mutates the input. */
export function shuffleIndices(indices: readonly number[], rng: Rng): number[] {
	const out = [...indices];
	for (let i = out.length - 1; i > 0; i--) {
		const j = Math.floor(rng() * (i + 1));
		[out[i], out[j]] = [out[j], out[i]];
	}
	return out;
}

/* ── Effect application ── */

function countOutposts(state: GameState, playerId: number): number {
	let count = 0;
	for (const key of Object.keys(state.ownership)) {
		const ownership = state.ownership[Number(key)];
		const space = BOARD_INDEX_MAP.get(Number(key));
		if (ownership?.ownerId !== playerId || !space || space.type !== "property") continue;
		count += ownership.outposts;
	}
	return count;
}

function countGalaxies(state: GameState, playerId: number): number {
	let count = 0;
	for (const key of Object.keys(state.ownership)) {
		const ownership = state.ownership[Number(key)];
		const space = BOARD_INDEX_MAP.get(Number(key));
		if (ownership?.ownerId === playerId && space?.type === "galaxy") count++;
	}
	return count;
}

/**
 * Apply a card's effect to a single player's credits / position.
 * Forward moves grant +200 per Earth crossing (canonical move rule); backward
 * moves grant no Earth credits. Landing on the Black Hole traps; leaving it
 * (or landing anywhere else) clears the trap. Wormholes are never triggered
 * by card moves — the effect writes the position directly.
 */
function applyCardEffect(
	nextPlayers: GameState["players"],
	playerIdx: number,
	effect: CardEffect,
	state: GameState,
): { creditsDelta: number; earthCredits: number; moved: boolean } {
	const player = nextPlayers[playerIdx];
	let creditsDelta = 0;
	let earthCredits = 0;
	let moved = false;

	switch (effect.kind) {
		case "gain": {
			player.credits = Math.max(0, player.credits + effect.credits);
			creditsDelta = effect.credits;
			break;
		}
		case "pay": {
			const paid = Math.min(player.credits, effect.credits);
			player.credits -= paid;
			creditsDelta = -paid;
			break;
		}
		case "payPerOutpost": {
			const owed = Math.min(player.credits, countOutposts(state, playerIdx) * effect.per);
			player.credits -= owed;
			creditsDelta = -owed;
			break;
		}
		case "payPerGalaxy": {
			const owed = Math.min(player.credits, countGalaxies(state, playerIdx) * effect.per);
			player.credits -= owed;
			creditsDelta = -owed;
			break;
		}
		case "advanceCells": {
			let pos = player.position;
			for (let i = 0; i < effect.cells; i++) {
				pos = (pos + 1) % BOARD_SIZE;
				if (pos === EARTH_INDEX) {
					earthCredits += EARTH_CREDITS;
				}
			}
			player.credits += earthCredits;
			player.position = pos;
			creditsDelta = earthCredits;
			moved = true;
			break;
		}
		case "moveBackCells": {
			let pos = player.position;
			for (let i = 0; i < effect.cells; i++) {
				pos = (pos - 1 + BOARD_SIZE) % BOARD_SIZE;
			}
			player.position = pos;
			moved = true;
			break;
		}
		case "moveTo": {
			player.position = effect.target;
			moved = true;
			break;
		}
		case "keep": {
			player.escapeThrusters += 1;
			break;
		}
	}

	// Black Hole trap semantics: landing on 14 traps; everywhere else frees.
	if (player.position === BLACK_HOLE_INDEX) {
		player.inBlackHole = true;
		player.blackHoleTurns = 0;
	} else {
		player.inBlackHole = false;
		player.blackHoleTurns = 0;
	}

	return { creditsDelta, earthCredits, moved };
}

function formatEffectDescription(
	card: CardDef,
	state: GameState,
	playerIdx: number,
	outcome: { earthCredits: number; destName: string | null },
): string {
	const effect = card.effect;
	const preCredits = state.players[playerIdx]?.credits ?? 0;
	switch (effect.kind) {
		case "gain":
			return `+${effect.credits} CR`;
		case "pay": {
			const paid = Math.min(preCredits, effect.credits);
			return `-${paid} CR`;
		}
		case "payPerOutpost": {
			const n = countOutposts(state, playerIdx);
			const owed = Math.min(preCredits, n * effect.per);
			return `-${owed} CR (${n} Outpost${n === 1 ? "" : "s"} × ${effect.per})`;
		}
		case "payPerGalaxy": {
			const n = countGalaxies(state, playerIdx);
			const owed = Math.min(preCredits, n * effect.per);
			return `-${owed} CR (${n} Galaxy${n === 1 ? "" : "ies"} × ${effect.per})`;
		}
		case "advanceCells":
			return `Advanced ${effect.cells} cells${outcome.earthCredits > 0 ? ` (+${outcome.earthCredits} Earth)` : ""}${outcome.destName ? ` → ${outcome.destName}` : ""}`;
		case "moveBackCells":
			return `Drift back ${effect.cells} cells${outcome.destName ? ` → ${outcome.destName}` : ""}`;
		case "moveTo":
			return outcome.destName ? `Jumped → ${outcome.destName}` : `Jumped → space ${effect.target}`;
		case "keep":
			return "Held as an Escape Thruster";
	}
}

/* ── Drawing a card ── */

export interface DrawResult {
	state: GameState;
	card: CardDef | null;
}

/**
 * Draw the card for the landing space `spaceIndex` (both directions: no draw
 * if the space is not a card space or the player cannot act). Returns the
 * new state and the drawn card (null when the deck is spent).
 *
 * Effects are applied in the same transition. The drawn card never
 * re-triggers resolution (no Buy/upgrade/rent dialogs) and the landing
 * move record is never replaced — conservation of lastMove keeps the
 * mover animation and the dialog guards deterministic.
 */
export function drawCard(state: GameState, spaceIndex: number, rng: Rng): DrawResult {
	if (state.winnerIndex !== null) return { state, card: null };
	const space = BOARD_INDEX_MAP.get(spaceIndex);
	if (space?.type !== "card") return { state, card: null };
	const playerIdx = state.currentPlayerIndex;
	const player = state.players[playerIdx];
	if (!player || player.bankrupt) return { state, card: null };

	const deckName = space.deck;
	const cards = CARDS_BY_DECK[deckName];
	const deckState = state.cards[deckName];

	let deck = [...deckState.deck];
	let discard = [...deckState.discard];
	let shuffled = deckState.shuffled;

	if (deck.length === 0) {
		if (discard.length === 0) return { state, card: null };
		deck = shuffleIndices(discard, rng);
		discard = [];
		shuffled = true;
	} else if (!shuffled) {
		deck = shuffleIndices(deck, rng);
		shuffled = true;
	}

	const picked = deck.shift();
	if (picked === undefined) return { state, card: null };
	const card = cards[picked];
	if (!card) return { state, card: null };

	const nextPlayers = state.players.map((p) => ({ ...p }));
	const outcome = applyCardEffect(nextPlayers, playerIdx, card.effect, state);

	// The discard pile receives everything except the kept Escape Thrusters
	// (the held card stays removed from the cycle permanently).
	if (card.effect.kind !== "keep") discard.push(picked);

	const nextCards: CardsState = {
		...state.cards,
		[deckName]: { deck, discard, shuffled },
	};

	const destName = outcome.moved
		? (BOARD_INDEX_MAP.get(nextPlayers[playerIdx].position)?.name ?? null)
		: null;
	const effectSummary = formatEffectDescription(card, state, playerIdx, {
		earthCredits: outcome.earthCredits,
		destName,
	});
	const logEntry = `${card.deck === "anomaly" ? "Cosmic Anomaly" : "Subspace Transmission"}: ${card.name} — ${effectSummary}`;

	const base = state.log.length >= 12 ? state.log.slice(-11) : [...state.log];
	base.push({ id: state.logSeq, text: logEntry });

	const next: GameState = {
		...state,
		players: nextPlayers,
		cards: nextCards,
		lastCard: { card, player: playerIdx },
		log: base,
		logSeq: state.logSeq + 1,
	};

	return { state: next, card };
}

/* ── Escape Thrusters ── */

/**
 * Free Black Hole exit for any player holding Escape Thrusters.
 * No-op unless the player is actively trapped with at least one thruster.
 */
export function useEscapeThrusters(state: GameState, playerId: number): GameState {
	if (isBlocked(state)) return state;
	if (state.winnerIndex !== null) return state;
	const player = state.players[playerId];
	if (!player || player.bankrupt || !player.inBlackHole || player.escapeThrusters <= 0)
		return state;

	const nextPlayers = state.players.map((p) =>
		p.id === playerId
			? { ...p, escapeThrusters: p.escapeThrusters - 1, inBlackHole: false, blackHoleTurns: 0 }
			: { ...p },
	);
	const base = state.log.length >= 12 ? state.log.slice(-11) : [...state.log];
	base.push({
		id: state.logSeq,
		text: `${player.name} used Escape Thrusters — freed from the Black Hole (${player.escapeThrusters - 1} held)`,
	});
	return {
		...state,
		players: nextPlayers,
		log: base,
		logSeq: state.logSeq + 1,
	};
}

/* ── Internal ── */

export { BOARD, BOARD_INDEX_MAP };
