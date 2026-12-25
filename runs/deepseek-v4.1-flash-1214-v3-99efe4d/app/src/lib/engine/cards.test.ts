import { describe, expect, it } from "vitest";
import { getSpace } from "./board";
import { resolveCard } from "./cardResolution";
import {
	addCardToDiscard,
	beginCardDraw,
	CARD_DECKS,
	CARD_DEFINITIONS,
	cardFeeAmount,
	cardsForDeck,
	createDeck,
	drawCard,
	getCard,
} from "./cards";
import { resolveLandingEconomy } from "./economy";
import { createGame } from "./game";
import { mortgageProperty } from "./liquidation";
import type { CardId, GameState, Ownership, Player } from "./types";

function seededRng(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (state * 1664525 + 1013904223) >>> 0;
		return state / 4294967296;
	};
}

function baseState(): GameState {
	return createGame(2, { rng: seededRng(41) });
}

function withPlayer(state: GameState, playerId: number, update: Partial<Player>): GameState {
	return {
		...state,
		players: state.players.map((player) =>
			player.id === playerId ? { ...player, ...update } : player,
		),
	};
}

function withOwnership(state: GameState, index: number, entry: Ownership | null): GameState {
	return {
		...state,
		ownership: state.ownership.map((candidate, spaceIndex) =>
			spaceIndex === index ? entry : candidate,
		),
	};
}

function pendingCardState(cardId: CardId, configure?: (state: GameState) => GameState): GameState {
	const card = getCard(cardId);
	if (!card) throw new Error(`Unknown card: ${cardId}`);
	const configured = configure ? configure(baseState()) : baseState();
	const decks = {
		...configured.decks,
		[card.deck]: { drawPile: [cardId], discardPile: [] },
	};
	const waiting = beginCardDraw({ ...configured, decks }, 0, card.deck);
	if (waiting.phase !== "card-draw") throw new Error("Expected card-draw phase");
	return waiting;
}

describe("card catalog and deck construction", () => {
	it("defines two valid decks within the 12–16 card target with unique ids", () => {
		for (const deck of CARD_DECKS) {
			const cards = cardsForDeck(deck);
			expect(cards.length).toBeGreaterThanOrEqual(12);
			expect(cards.length).toBeLessThanOrEqual(16);
			for (const card of cards) {
				expect(card.deck).toBe(deck);
				expect(card.summary.length).toBeGreaterThan(0);
				expect(card.flavor.length).toBeGreaterThan(0);
			}
		}
		const ids = CARD_DEFINITIONS.map((card) => card.id);
		expect(new Set(ids).size).toBe(ids.length);
		expect(CARD_DEFINITIONS).toHaveLength(
			cardsForDeck("cosmic-anomaly").length + cardsForDeck("subspace-transmission").length,
		);
	});

	it("includes the named example cards with their required effects", () => {
		expect(getCard("gravity-surge")?.effect).toEqual({ kind: "trap-black-hole" });
		expect(getCard("solar-flare")?.effect).toEqual({ kind: "per-level-fee", perLevel: 25 });
		expect(getCard("hyperjump")?.effect).toEqual({ kind: "move-to", spaceIndex: 27 });
		expect(getCard("mining-dividend")?.effect).toEqual({ kind: "credit", amount: 100 });
		expect(getCard("escape-thrusters")?.effect).toEqual({ kind: "thruster" });
		expect(getCard("hull-repair")?.effect).toEqual({ kind: "fee", amount: 50 });
		expect(getCard("missing-card")).toBeNull();
	});

	it("shuffles deterministically from a seeded rng but varies between seeds", () => {
		const first = createDeck("cosmic-anomaly", seededRng(11));
		const second = createDeck("cosmic-anomaly", seededRng(11));
		const third = createDeck("cosmic-anomaly", seededRng(12));
		expect(first).toEqual(second);
		expect(first.drawPile).not.toEqual(third.drawPile);
		expect(new Set(first.drawPile).size).toBe(cardsForDeck("cosmic-anomaly").length);
		expect(first.drawPile).not.toEqual(cardsForDeck("cosmic-anomaly").map((card) => card.id));
	});
});

describe("deck drawing, discarding, and reshuffling", () => {
	it("draws every card once before reshuffling the discard pile", () => {
		let deck = createDeck("subspace-transmission", seededRng(5));
		const firstCycle: CardId[] = [];
		for (let draw = 0; draw < cardsForDeck("subspace-transmission").length; draw += 1) {
			const drawn = drawCard(deck);
			if (!drawn) throw new Error("Expected a card");
			firstCycle.push(drawn.cardId);
			deck = addCardToDiscard(drawn.deckState, drawn.cardId);
		}
		expect(new Set(firstCycle).size).toBe(firstCycle.length);
		expect(deck.drawPile).toHaveLength(0);
		expect(deck.discardPile).toHaveLength(firstCycle.length);
		expect(drawCard({ drawPile: [], discardPile: [] })).toBeNull();

		const secondCycle: CardId[] = [];
		for (let draw = 0; draw < firstCycle.length; draw += 1) {
			const drawn = drawCard(deck, seededRng(29));
			if (!drawn) throw new Error("Expected a reshuffled card");
			secondCycle.push(drawn.cardId);
			deck = drawn.deckState;
		}
		expect(new Set(secondCycle).size).toBe(firstCycle.length);
		expect([...secondCycle].sort()).toEqual([...firstCycle].sort());
		expect(drawCard(deck)).toBeNull();
	});

	it("cycles card spaces through draw, discard, and reshuffle deterministically", () => {
		const deck = "cosmic-anomaly";
		const base = baseState();
		let state: GameState = {
			...base,
			decks: {
				...base.decks,
				[deck]: { drawPile: [], discardPile: ["gravity-surge", "meteor-shower"] },
			},
		};
		const first = resolveLandingEconomy(state, 0, 4, { rng: seededRng(9) });
		expect(first.phase).toBe("card-draw");
		expect(first.pendingCard).not.toBeNull();
		const firstCard = first.pendingCard?.cardId;
		if (!firstCard) throw new Error("Expected pending card");
		expect(first.decks[deck].drawPile).toHaveLength(1);
		expect(first.decks[deck].discardPile).toEqual([]);
		state = resolveCard(first);
		expect(state.phase).toBe("awaiting-end-turn");

		const second = resolveLandingEconomy(state, 0, 4);
		expect(second.phase).toBe("card-draw");
		expect(second.pendingCard?.cardId).not.toBe(firstCard);
		expect(second.decks[deck].drawPile).toHaveLength(0);
		expect(second.decks[deck].discardPile).toContain(firstCard);
		state = resolveCard(second);
		expect(state.phase).toBe("awaiting-end-turn");

		const reshuffled = resolveLandingEconomy(state, 0, 4, { rng: seededRng(13) });
		expect(reshuffled.phase).toBe("card-draw");
		expect(reshuffled.decks[deck].drawPile).toHaveLength(1);
		expect(reshuffled.decks[deck].discardPile).toEqual([]);
		expect(["gravity-surge", "meteor-shower"]).toContain(reshuffled.pendingCard?.cardId);
	});

	it("falls through to awaiting-end-turn when both piles are empty", () => {
		const base = baseState();
		const empty: GameState = {
			...base,
			decks: {
				...base.decks,
				"cosmic-anomaly": { drawPile: [], discardPile: [] },
			},
		};
		const next = beginCardDraw(empty, 0, "cosmic-anomaly");
		expect(next.phase).toBe("awaiting-end-turn");
		expect(next.pendingCard).toBeNull();
	});
});

describe("card effects", () => {
	it("credits positive effects and discards the resolved card", () => {
		const waiting = pendingCardState("mining-dividend");
		const next = resolveCard(waiting);
		expect(next.phase).toBe("awaiting-end-turn");
		expect(next.players[0].credits).toBe(1600);
		expect(next.pendingCard).toBeNull();
		expect(next.decks["subspace-transmission"].discardPile).toContain("mining-dividend");
		expect(next.lastEvent).toMatchObject({
			type: "card",
			playerId: 0,
			cardId: "mining-dividend",
			amount: 100,
		});
		expect(resolveCard(next)).toBe(next);
	});

	it("charges flat fees and discards the card", () => {
		const waiting = pendingCardState("hull-repair");
		const next = resolveCard(waiting);
		expect(next.phase).toBe("awaiting-end-turn");
		expect(next.players[0].credits).toBe(1450);
		expect(next.decks["subspace-transmission"].discardPile).toContain("hull-repair");
		expect(next.lastEvent).toMatchObject({ type: "card", cardId: "hull-repair", amount: 50 });
	});

	it("charges per-level fees only for the drawer's upgrade levels", () => {
		const waiting = pendingCardState("solar-flare", (state) => {
			let next = withOwnership(state, 1, { ownerId: 0, level: 2, mortgaged: false });
			next = withOwnership(next, 2, { ownerId: 0, level: 4, mortgaged: false });
			return withOwnership(next, 5, { ownerId: 1, level: 3, mortgaged: false });
		});
		expect(cardFeeAmount({ kind: "per-level-fee", perLevel: 25 }, waiting.ownership, 0)).toBe(150);
		const next = resolveCard(waiting);
		expect(next.phase).toBe("awaiting-end-turn");
		expect(next.players[0].credits).toBe(1350);
		expect(next.lastEvent).toMatchObject({ type: "card", cardId: "solar-flare", amount: 150 });
	});

	it("charges zero when Solar Flare finds no owned upgrade levels", () => {
		const waiting = pendingCardState("solar-flare");
		const next = resolveCard(waiting);
		expect(next.phase).toBe("awaiting-end-turn");
		expect(next.players[0].credits).toBe(1500);
		expect(next.lastEvent).toMatchObject({ type: "card", cardId: "solar-flare", amount: 0 });
	});

	it("enters liquidation for the full card fee and settles after mortgaging", () => {
		const waiting = pendingCardState("hull-repair", (state) =>
			withOwnership(withPlayer(state, 0, { credits: 20 }), 1, {
				ownerId: 0,
				level: 0,
				mortgaged: false,
			}),
		);
		const liquidating = resolveCard(waiting);
		expect(liquidating.phase).toBe("liquidation");
		expect(liquidating.debt).toEqual({ amount: 50, creditorId: null, reason: "card" });
		expect(liquidating.players[0].credits).toBe(20);
		expect(liquidating.lastEvent).toMatchObject({
			type: "debt",
			amount: 50,
			reason: "card",
			creditorId: null,
		});
		const settled = mortgageProperty(liquidating, 1);
		expect(settled.phase).toBe("awaiting-end-turn");
		expect(settled.players[0].credits).toBe(0);
		expect(settled.ownership[1]?.mortgaged).toBe(true);
		expect(settled.debt).toBeNull();
	});

	it("relocates with Hyperjump and resolves the Moon landing", () => {
		const waiting = pendingCardState("hyperjump");
		const next = resolveCard(waiting);
		expect(next.phase).toBe("buy-decision");
		expect(next.pendingPrompt).toEqual({ spaceIndex: 27, playerId: 0 });
		expect(next.players[0].position).toBe(27);
		expect(next.players[0].credits).toBe(1500);
		expect(next.lastMove).toEqual({
			playerId: 0,
			from: 0,
			to: 27,
			steps: [27],
			earthGrants: 0,
			trappedByBlackHole: false,
		});
		expect(next.decks["cosmic-anomaly"].discardPile).toContain("hyperjump");
	});

	it("charges Moon rent when Hyperjump lands on a rival property", () => {
		const moon = getSpace(27);
		expect(moon.kind).toBe("property");
		const waiting = pendingCardState("hyperjump", (state) =>
			withOwnership(state, 27, { ownerId: 1, level: 0, mortgaged: false }),
		);
		const next = resolveCard(waiting);
		expect(next.phase).toBe("awaiting-end-turn");
		expect(next.players[0].credits).toBe(1390);
		expect(next.players[1].credits).toBe(1610);
		expect(next.lastMove?.to).toBe(27);
		expect(next.lastEvent).toMatchObject({
			type: "rent",
			payerId: 0,
			ownerId: 1,
			spaceIndex: 27,
			amount: 110,
		});
	});

	it("pulls with Gravity Surge directly into the Black Hole", () => {
		const waiting = pendingCardState("gravity-surge");
		const next = resolveCard(waiting);
		expect(next.phase).toBe("awaiting-end-turn");
		const player = next.players[0];
		expect(player.position).toBe(14);
		expect(player.inBlackHole).toBe(true);
		expect(player.blackHoleTurns).toBe(0);
		expect(player.credits).toBe(1500);
		expect(next.lastMove).toEqual({
			playerId: 0,
			from: 0,
			to: 14,
			steps: [14],
			earthGrants: 0,
			trappedByBlackHole: true,
		});
		expect(next.lastEvent).toMatchObject({ type: "card", cardId: "gravity-surge", to: 14 });
	});
});
