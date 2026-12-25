import { describe, expect, it } from "vitest";
import { resolveCard } from "./cardResolution";
import { beginCardDraw, getCard } from "./cards";
import { createGame, resolveBlackHole, rollDiceAndMove } from "./game";
import { declareBankruptcy } from "./liquidation";
import type { GameState, Player } from "./types";

function baseState(): GameState {
	return createGame(2);
}

function pendingCardState(cardId: Parameters<typeof getCard>[0]): GameState {
	const card = getCard(cardId);
	if (!card) throw new Error(`Missing card ${cardId}`);
	const state = baseState();
	const decks = {
		...state.decks,
		[card.deck]: { drawPile: [cardId], discardPile: [] },
	};
	const waiting = beginCardDraw({ ...state, decks }, 0, card.deck);
	if (!waiting) throw new Error("Expected card draw");
	return waiting;
}

function trappedWithThruster(turns: number, credits: number): GameState {
	const base = baseState();
	const player: Player = {
		...base.players[0],
		position: 14,
		inBlackHole: true,
		blackHoleTurns: turns,
		credits,
		heldThrusters: ["escape-thrusters"],
	};
	return {
		...base,
		players: base.players.map((candidate, index) => (index === 0 ? player : candidate)),
	};
}

describe("Escape Thrusters", () => {
	it("keeps a drawn thruster out of the deck cycle or discards it on choice", () => {
		const waiting = pendingCardState("escape-thrusters");
		const kept = resolveCard(waiting, "keep");
		expect(kept.players[0].heldThrusters).toEqual(["escape-thrusters"]);
		expect(kept.decks["subspace-transmission"].drawPile).toHaveLength(0);
		expect(kept.decks["subspace-transmission"].discardPile).toEqual([]);

		const discarded = resolveCard(waiting, "discard");
		expect(discarded.players[0].heldThrusters).toEqual([]);
		expect(discarded.decks["subspace-transmission"].discardPile).toEqual(["escape-thrusters"]);
	});

	it("spends a held thruster from the Black Hole choice without charging fuel", () => {
		const trapped = trappedWithThruster(0, 100);
		const waiting = rollDiceAndMove(trapped, { dice: [1, 2] });
		expect(waiting.phase).toBe("black-hole-choice");
		const next = resolveBlackHole(waiting, "thruster");
		expect(next.players[0].credits).toBe(100);
		expect(next.players[0].heldThrusters).toEqual([]);
		expect(next.lastMove?.escapedBlackHole).toBe("thruster");
		expect(next.lastMove?.to).toBe(17);
	});

	it("auto-spends a held thruster on the third trapped attempt before fuel", () => {
		const trapped = trappedWithThruster(2, 40);
		const next = rollDiceAndMove(trapped, { dice: [1, 2] });
		expect(next.players[0].credits).toBe(40);
		expect(next.players[0].heldThrusters).toEqual([]);
		expect(next.decks["subspace-transmission"].discardPile).toEqual(["escape-thrusters"]);
		expect(next.lastMove?.escapedBlackHole).toBe("thruster");
		expect(next.players[0].position).toBe(17);
	});

	it("returns held thrusters to the discard pile on bankruptcy", () => {
		const trapped = trappedWithThruster(1, 10);
		const liquidating: GameState = {
			...trapped,
			phase: "liquidation",
			debt: { amount: 50, creditorId: null, reason: "fuel" },
		};
		const next = declareBankruptcy(liquidating);
		expect(next.players[0].heldThrusters).toEqual([]);
		expect(next.decks["subspace-transmission"].discardPile).toEqual(["escape-thrusters"]);
	});
});
