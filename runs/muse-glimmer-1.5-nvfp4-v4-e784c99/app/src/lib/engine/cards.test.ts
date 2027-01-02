import { describe, expect, it } from "vitest";
import { BLACK_HOLE_INDEX } from "./board";
import {
	ANOMALY_CARDS,
	acknowledgeCard,
	applyCard,
	cardById,
	drawCard,
	initialDeck,
	SUBSPACE_CARDS,
	seededRng,
	shuffle,
} from "./cards";
import { createGame, endTurn, rollDiceAndMove } from "./game";
import type { GameState, Player } from "./types";

function withPlayer(state: GameState, patch: Partial<Player>, index = 0): GameState {
	return { ...state, players: state.players.map((p, i) => (i === index ? { ...p, ...patch } : p)) };
}

function own(
	state: GameState,
	index: number,
	ownerId: string,
	level: 0 | 1 | 2 | 3 | 4 = 0,
): GameState {
	return {
		...state,
		ownership: { ...state.ownership, [index]: { ownerId, upgradeLevel: level, mortgaged: false } },
	};
}

describe("deck definitions", () => {
	it("has 12-16 cards per deck with unique ids and matching deck field", () => {
		for (const deck of [ANOMALY_CARDS, SUBSPACE_CARDS]) {
			expect(deck.length).toBeGreaterThanOrEqual(12);
			expect(deck.length).toBeLessThanOrEqual(16);
			expect(new Set(deck.map((c) => c.id)).size).toBe(deck.length);
			for (const c of deck) expect(c.deck).toBe(deck === ANOMALY_CARDS ? "anomaly" : "subspace");
		}
	});
	it("covers every effect type", () => {
		const types = new Set([...ANOMALY_CARDS, ...SUBSPACE_CARDS].map((c) => c.effect.type));
		expect(types).toEqual(
			new Set([
				"collect",
				"pay",
				"payPerUpgradeLevel",
				"moveTo",
				"moveForward",
				"sendToBlackHole",
				"keepEscapeThrusters",
			]),
		);
	});
	it("cardById throws on unknown id", () => {
		expect(() => cardById("nope")).toThrow(RangeError);
	});
});

describe("shuffle & draw cycle", () => {
	it("shuffle is deterministic given rng and a permutation", () => {
		const items = Array.from({ length: 14 }, (_, i) => i);
		const a = shuffle(items, seededRng(7));
		expect(a).toEqual(shuffle(items, seededRng(7)));
		expect([...a].sort((x, y) => x - y)).toEqual(items);
	});
	it("initialDeck is a full shuffled pile with empty discard", () => {
		const deck = initialDeck("anomaly", seededRng(3));
		expect(deck.drawPile).toHaveLength(ANOMALY_CARDS.length);
		expect(new Set(deck.drawPile).size).toBe(deck.drawPile.length);
		expect(deck.discardPile).toEqual([]);
	});
	it("a full cycle draws each card exactly once", () => {
		let state = createGame(2);
		const drawn: string[] = [];
		for (let i = 0; i < ANOMALY_CARDS.length; i += 1) {
			const d = drawCard(state, "anomaly", seededRng(i + 1));
			expect(d.card).not.toBeNull();
			drawn.push(d.card?.id ?? "");
			state = d.state;
		}
		expect(new Set(drawn).size).toBe(ANOMALY_CARDS.length);
		expect(state.decks.anomaly.drawPile).toEqual([]);
	});
	it("reshuffles the discard pile only when the draw pile is empty", () => {
		let state = createGame(2);
		const discarded: string[] = [];
		for (let i = 0; i < SUBSPACE_CARDS.length; i += 1) {
			const d = drawCard(state, "subspace", seededRng(i));
			expect(d.card).not.toBeNull();
			if (d.card) discarded.push(d.card.id);
			state = d.state;
		}
		expect(state.decks.subspace.drawPile).toEqual([]);
		const exhausted = {
			...state,
			decks: { ...state.decks, subspace: { drawPile: [], discardPile: discarded } },
		};
		const next = drawCard(exhausted, "subspace", seededRng(99));
		expect(next.card).not.toBeNull();
		expect(next.state.decks.subspace.drawPile).toHaveLength(SUBSPACE_CARDS.length - 1);
		expect(next.state.decks.subspace.discardPile).toEqual([]);
	});
	it("returns null when both piles are empty (thrusters held)", () => {
		const state = {
			...createGame(2),
			decks: {
				...createGame(2).decks,
				subspace: { drawPile: [], discardPile: [] },
			},
		};
		expect(drawCard(state, "subspace", seededRng(1)).card).toBeNull();
	});
	it("drawCard does not mutate the input state", () => {
		const state = createGame(2);
		const before = [...state.decks.anomaly.drawPile];
		drawCard(state, "anomaly", seededRng(1));
		expect(state.decks.anomaly.drawPile).toEqual(before);
	});
});

describe("applyCard effects", () => {
	it("collect adds credits and sets awaitingCard", () => {
		const s = applyCard(createGame(2), cardById("mining-dividend"));
		expect(s.players[0]?.credits).toBe(1600);
		expect(s.phase).toBe("awaitingCard");
		expect(s.lastCardDraw).toEqual({ deck: "subspace", cardId: "mining-dividend", playerId: "p0" });
		expect(s.decks.subspace.discardPile).toContain("mining-dividend");
	});
	it("pay deducts when affordable", () => {
		const s = applyCard(createGame(2), cardById("hull-repair"));
		expect(s.players[0]?.credits).toBe(1450);
		expect(s.pendingAction).toBeNull();
	});
	it("unaffordable pay queues creditor-null liquidation after acknowledge", () => {
		const s = applyCard(withPlayer(createGame(2), { credits: 30 }), cardById("cosmic-ray-burst"));
		expect(s.players[0]?.credits).toBe(30);
		expect(s.phase).toBe("awaitingCard");
		expect(s.pendingAction).toEqual({
			kind: "liquidation",
			spaceIndex: 0,
			amount: 100,
			creditorId: null,
		});
		const acked = acknowledgeCard(s);
		expect(acked.phase).toBe("awaitingLiquidation");
		expect(acked.lastCardDraw).toBeNull();
	});
	it("payPerUpgradeLevel sums the current player's upgrade levels only", () => {
		let s = own(own(createGame(2), 1, "p0", 2), 2, "p0", 1);
		s = own(s, 5, "p1", 3);
		const out = applyCard(s, cardById("solar-flare")); // (2+1) * 25 = 75
		expect(out.players[0]?.credits).toBe(1425);
		expect(out.players[1]?.credits).toBe(1500);
	});
	it("moveTo relocates without a grant or chain", () => {
		const s = applyCard(
			withPlayer(createGame(2), { position: 26, credits: 1500 }),
			cardById("hyperjump"),
		);
		expect(s.players[0]?.position).toBe(27);
		expect(s.players[0]?.credits).toBe(1500);
	});
	it("moveForward wraps without a grant", () => {
		const s = applyCard(withPlayer(createGame(2), { position: 26 }), cardById("temporal-slip"));
		expect(s.players[0]?.position).toBe(4);
		expect(s.players[0]?.credits).toBe(1500);
	});
	it("sendToBlackHole traps; acknowledge goes to awaitingEndTurn", () => {
		const s = applyCard(createGame(2), cardById("gravity-surge"));
		expect(s.players[0]).toMatchObject({
			position: BLACK_HOLE_INDEX,
			inBlackHole: true,
			blackHoleTurns: 0,
		});
		expect(acknowledgeCard(s).phase).toBe("awaitingEndTurn");
	});
	it("move onto the Black Hole traps", () => {
		const s = applyCard(withPlayer(createGame(2), { position: 13 }), cardById("gravity-well"));
		expect(s.players[0]?.inBlackHole).toBe(true);
	});
	it("keepEscapeThrusters sets the flag and stays out of the discard pile", () => {
		const s = applyCard(createGame(2), cardById("escape-thrusters"));
		expect(s.players[0]?.hasEscapeThrusters).toBe(true);
		expect(s.decks.subspace.discardPile).not.toContain("escape-thrusters");
	});
	it("drawing Escape Thrusters while already holding one discards the duplicate", () => {
		const base = withPlayer(createGame(2), { hasEscapeThrusters: true });
		// As drawCard leaves it: the drawn card is already out of the draw pile.
		const held = {
			...base,
			decks: {
				...base.decks,
				subspace: {
					...base.decks.subspace,
					drawPile: base.decks.subspace.drawPile.filter((id) => id !== "escape-thrusters"),
				},
			},
		};
		const s = applyCard(held, cardById("escape-thrusters"));
		expect(s.players[0]?.hasEscapeThrusters).toBe(true);
		expect(s.decks.subspace.discardPile).toContain("escape-thrusters");
		// Conservation: every subspace card is in exactly one pile.
		const all = [...s.decks.subspace.drawPile, ...s.decks.subspace.discardPile];
		expect(all).toHaveLength(SUBSPACE_CARDS.length);
		expect(new Set(all).size).toBe(all.length);
	});
	it("thrusters save a card trap: return to Earth free, card discarded", () => {
		const held = withPlayer(createGame(2), { hasEscapeThrusters: true, position: 5 });
		const s = applyCard(held, cardById("gravity-surge"));
		expect(s.players[0]).toMatchObject({
			position: 0,
			inBlackHole: false,
			hasEscapeThrusters: false,
			credits: 1500,
		});
		expect(s.decks.subspace.discardPile).toContain("escape-thrusters");
		expect(s.decks.anomaly.discardPile).toContain("gravity-surge");
	});
	it("thrusters save a dice trap", () => {
		const start = withPlayer(createGame(2), { position: 12, hasEscapeThrusters: true });
		const s = rollDiceAndMove(start, [1, 1]); // 12 -> 14
		expect(s.players[0]).toMatchObject({
			position: 0,
			inBlackHole: false,
			hasEscapeThrusters: false,
		});
		expect(s.lastMove?.trapped).toBe(false);
		expect(s.lastMove?.finalPosition).toBe(0);
	});
	it("applyCard and acknowledgeCard are no-ops in wrong phases", () => {
		const s = createGame(2);
		expect(acknowledgeCard(s)).toBe(s);
		const rolled = rollDiceAndMove(s, [1, 2]); // awaitingBuy
		expect(applyCard(rolled, cardById("mining-dividend"))).toBe(rolled);
	});
	it("landing on a card space draws and applies it via rollDiceAndMove", () => {
		const s = rollDiceAndMove(createGame(2), [2, 2], undefined, seededRng(42));
		expect(s.phase).toBe("awaitingCard");
		expect(s.lastCardDraw?.deck).toBe("anomaly");
		expect(s.lastCardDraw?.playerId).toBe("p0");
	});
});

describe("endTurn with cards", () => {
	it("endTurn is a no-op while a card is showing", () => {
		const s = applyCard(createGame(2), cardById("mining-dividend"));
		expect(endTurn(s)).toBe(s);
	});
});
