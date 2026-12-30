/**
 * Milestone 3 — interstellar card decks & card effects (docs/4-milestone-twists.md §1).
 * Deck shuffling/cycling/reshuffling, every effect applied through resolveCard, and the
 * keepable Escape Thrusters escape path — all deterministic via injected rng.
 */
import { describe, expect, it } from "vitest";
import {
	ANOMALY_CARDS,
	cardDef,
	countOutposts,
	createDecks,
	drawFromDeck,
	ESCAPE_THRUSTERS_ID,
	SUBSPACE_CARDS,
} from "./cards";
import { createGame, resolveCard, rollDiceAndMove } from "./game";
import { mulberry32 } from "./rng";
import type { CardDeck, CardId, GameState, OwnedTile, Rng } from "./types";
import { BLACK_HOLE_INDEX, BOARD_SIZE, EARTH_GRANT, STARTING_CREDITS } from "./types";

/** Rng yielding exact die faces in order (mid-bin so floor() is exact), like game.test.ts. */
function diceRng(faces: readonly number[]): Rng {
	let cursor = 0;
	return () => {
		const face = faces[cursor % faces.length];
		cursor += 1;
		if (face === undefined) {
			throw new Error("diceRng exhausted");
		}
		return (face - 1 + 0.5) / 6;
	};
}

/** State with a pending draw prompt for `cardId` (deck pile seeded from the shuffled decks). */
function drawPromptState(
	cardId: CardId,
	overrides: { position?: number; credits?: number; hand?: readonly CardId[] } = {},
	ownership: Readonly<Record<number, OwnedTile>> = {},
): GameState {
	const base = createGame(2, undefined, undefined, mulberry32(11));
	const card = cardDef(cardId);
	const players = base.players.map((player, index) => {
		if (index !== 0) {
			return player;
		}
		return {
			...player,
			position: overrides.position ?? player.position,
			credits: overrides.credits ?? player.credits,
			hand: overrides.hand ?? [],
		};
	});
	return {
		...base,
		players,
		ownership,
		phase: "decision",
		prompt: { kind: "draw", deck: card.deck, cardId },
	};
}

function activeCredits(state: GameState): number {
	const player = state.players[state.currentPlayerIndex];
	if (!player) {
		throw new Error("no active player");
	}
	return player.credits;
}

describe("M3 deck construction & cycling", () => {
	it("ships 12–16 cards per deck with the keepable thruster only in Subspace", () => {
		for (const deck of [ANOMALY_CARDS, SUBSPACE_CARDS]) {
			expect(deck.length).toBeGreaterThanOrEqual(12);
			expect(deck.length).toBeLessThanOrEqual(16);
		}
		const thrusters = SUBSPACE_CARDS.filter((card) => card.effect.kind === "keep");
		expect(thrusters).toHaveLength(1);
		expect(thrusters[0]?.id).toBe(ESCAPE_THRUSTERS_ID);
		expect(ANOMALY_CARDS.some((card) => card.effect.kind === "keep")).toBe(false);
		expect(new Set(ANOMALY_CARDS.map((card) => card.id)).size).toBe(ANOMALY_CARDS.length);
		expect(new Set(SUBSPACE_CARDS.map((card) => card.id)).size).toBe(SUBSPACE_CARDS.length);
	});

	it("shuffles deterministically per seed and differs across seeds", () => {
		const a = createDecks(mulberry32(5));
		const b = createDecks(mulberry32(5));
		const c = createDecks(mulberry32(6));
		expect(a.anomaly.draw).toEqual(b.anomaly.draw);
		expect(a.anomaly.draw).not.toEqual(c.anomaly.draw);
		expect(a.anomaly.draw).toHaveLength(ANOMALY_CARDS.length);
		expect(a.subspace.draw).toHaveLength(SUBSPACE_CARDS.length);
	});

	it("never repeats a card until the discard pile reshuffles back in", () => {
		let decks = createDecks(mulberry32(9));
		const seen: CardId[] = [];
		for (let i = 0; i < ANOMALY_CARDS.length; i += 1) {
			const drawn = drawFromDeck(decks, "anomaly", mulberry32(100 + i));
			// Mirrors resolveCard: the drawn card cycles to the discard pile after its effect.
			decks = {
				...drawn.decks,
				anomaly: {
					...drawn.decks.anomaly,
					discard: [...drawn.decks.anomaly.discard, drawn.cardId],
				},
			};
			seen.push(drawn.cardId);
		}
		expect(new Set(seen).size).toBe(ANOMALY_CARDS.length);
		expect(decks.anomaly.draw).toHaveLength(0);
		expect(decks.anomaly.discard).toHaveLength(ANOMALY_CARDS.length);

		// Next draw reshuffles the full discard pile — same cards, new order.
		const reshuffled = drawFromDeck(decks, "anomaly", mulberry32(77));
		expect(reshuffled.decks.anomaly.draw).toHaveLength(ANOMALY_CARDS.length - 1);
		expect([...reshuffled.decks.anomaly.draw, reshuffled.cardId].sort()).toEqual(
			ANOMALY_CARDS.map((card) => card.id).sort(),
		);
		expect(reshuffled.decks.anomaly.discard).toHaveLength(0);
	});

	it("throws when a deck is exhausted with nothing to reshuffle", () => {
		const empty = {
			anomaly: { draw: [], discard: [] },
			subspace: { draw: [], discard: [] },
		} satisfies Record<CardDeck, { draw: CardId[]; discard: CardId[] }>;
		expect(() => drawFromDeck(empty, "anomaly", mulberry32(1))).toThrow(/exhausted/i);
	});

	it("createGame seeds both decks and logs nothing extra by default", () => {
		const state = createGame(2, undefined, undefined, mulberry32(3));
		expect(state.decks.anomaly.draw).toHaveLength(ANOMALY_CARDS.length);
		expect(state.decks.subspace.draw).toHaveLength(SUBSPACE_CARDS.length);
		expect(state.decks.anomaly.discard).toHaveLength(0);
	});
});

describe("M3 card effects via resolveCard", () => {
	it("collect credits and cycles the card to the discard pile", () => {
		const state = drawPromptState("subspace-mining-dividend", { credits: 500 });
		const next = resolveCard(state);
		expect(activeCredits(next)).toBe(600);
		expect(next.decks.subspace.discard).toContain("subspace-mining-dividend");
		expect(next.phase).toBe("awaiting-end");
		expect(next.prompt).toBeNull();
	});

	it("pay clamps at zero credits and still resolves the turn", () => {
		const state = drawPromptState("subspace-hull-repair", { credits: 30 });
		const next = resolveCard(state);
		expect(activeCredits(next)).toBe(0);
		expect(next.phase).toBe("awaiting-end");
	});

	it("solar flare bills 25 CR per built Outpost (Starbase counts as 3)", () => {
		const ownership: Record<number, OwnedTile> = {
			1: { ownerId: 0, outposts: 2, mortgaged: false },
			2: { ownerId: 0, outposts: 1, mortgaged: false },
			5: { ownerId: 0, outposts: 4, mortgaged: false },
			8: { ownerId: 1, outposts: 3, mortgaged: false },
		};
		expect(countOutposts(ownership, 0)).toBe(2 + 1 + 3);
		const state = drawPromptState("anomaly-solar-flare", { credits: 1000 }, ownership);
		const next = resolveCard(state);
		expect(activeCredits(next)).toBe(1000 - 6 * 25);
	});

	it("Hyperjump flies to The Moon without an Earth grant (no forward wrap)", () => {
		const state = drawPromptState("anomaly-hyperjump", { position: 4 });
		const next = resolveCard(state);
		expect(next.players[0]?.position).toBe(27);
		expect(activeCredits(next)).toBe(STARTING_CREDITS);
		expect(next.phase).toBe("awaiting-end");
	});

	it("Gravity Well Collapse pays the flyby grant when the wrap crosses Earth", () => {
		const state = drawPromptState("anomaly-gravity-well", { position: 27 });
		const next = resolveCard(state);
		expect(next.players[0]?.position).toBe(0);
		expect(activeCredits(next)).toBe(STARTING_CREDITS + EARTH_GRANT);
	});

	it("forward moveSteps that wrap Earth pay the grant; backward drifts never do", () => {
		const forward = resolveCard(drawPromptState("anomaly-solar-wind", { position: 26 }));
		expect(forward.players[0]?.position).toBe(29 % BOARD_SIZE);
		expect(activeCredits(forward)).toBe(STARTING_CREDITS + EARTH_GRANT);

		const backward = resolveCard(drawPromptState("anomaly-nebula-drift", { position: 2 }));
		expect(backward.players[0]?.position).toBe(27);
		expect(activeCredits(backward)).toBe(STARTING_CREDITS);
	});

	it("Gravity Surge traps the ship at the Event Horizon; no prompt follows", () => {
		const state = drawPromptState("anomaly-gravity-surge", { position: 18 });
		const next = resolveCard(state);
		expect(next.players[0]?.position).toBe(BLACK_HOLE_INDEX);
		expect(next.players[0]?.inBlackHole).toBe(true);
		expect(next.players[0]?.blackHoleTurns).toBe(0);
		expect(next.phase).toBe("awaiting-end");
		expect(next.prompt).toBeNull();
	});

	it("Escape Thrusters is kept in hand, leaves the deck, and never hits discard", () => {
		const state = drawPromptState(ESCAPE_THRUSTERS_ID, { position: 11 });
		const before = state.decks.subspace.draw.length;
		const next = resolveCard(state);
		expect(next.players[0]?.hand).toContain(ESCAPE_THRUSTERS_ID);
		expect(next.decks.subspace.discard).not.toContain(ESCAPE_THRUSTERS_ID);
		expect(next.decks.subspace.draw).toHaveLength(before);
		expect(next.phase).toBe("awaiting-end");
	});

	it("resolveCard refuses outside the draw prompt", () => {
		expect(() => resolveCard(createGame(2))).toThrow(/phase/i);
	});
});

describe("M3 Escape Thrusters at the Event Horizon", () => {
	function trappedState(hand: readonly CardId[], credits = STARTING_CREDITS): GameState {
		const base = createGame(2, undefined, undefined, mulberry32(4));
		const players = base.players.map((player, index) =>
			index === 0
				? {
						...player,
						position: BLACK_HOLE_INDEX,
						inBlackHole: true,
						blackHoleTurns: 1,
						credits,
						hand,
					}
				: player,
		);
		return { ...base, players, phase: "awaiting-roll" as const };
	}

	it("a non-doubles roll spends the kept card for a free escape", () => {
		const result = rollDiceAndMove(trappedState([ESCAPE_THRUSTERS_ID]), diceRng([2, 3]));
		expect(result.events.escaped).toEqual({ method: "thruster" });
		expect(result.state.players[0]?.hand).toHaveLength(0);
		expect(result.state.decks.subspace.discard).toContain(ESCAPE_THRUSTERS_ID);
		expect(result.state.players[0]?.credits).toBe(STARTING_CREDITS);
		expect(result.state.players[0]?.inBlackHole).toBe(false);
		expect(result.state.players[0]?.position).toBe((BLACK_HOLE_INDEX + 5) % BOARD_SIZE);
	});

	it("doubles keep priority — the thruster stays in hand", () => {
		const result = rollDiceAndMove(trappedState([ESCAPE_THRUSTERS_ID]), diceRng([3, 3]));
		expect(result.events.escaped).toEqual({ method: "doubles" });
		expect(result.state.players[0]?.hand).toContain(ESCAPE_THRUSTERS_ID);
		expect(result.state.decks.subspace.discard).not.toContain(ESCAPE_THRUSTERS_ID);
	});

	it("without the card the fuel path still applies (50 CR burn)", () => {
		const result = rollDiceAndMove(trappedState([], 200), diceRng([2, 4]));
		expect(result.events.escaped).toEqual({ method: "fuel" });
		expect(result.state.players[0]?.credits).toBe(150);
	});
});
