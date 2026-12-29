import { describe, expect, it } from "vitest";
import { declareBankruptcy } from "./debt";
import { createGame, endTurn, STARTING_CREDITS } from "./game";
import type { GameState, Ownership, PlayerState } from "./types";

/**
 * Bankruptcy elimination, victory detection and turn-order skipping
 * (docs/3-milestone-economy.md §4).
 */

function place(
	state: GameState,
	playerId: string,
	pos: number,
	extra: Partial<PlayerState> = {},
): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === playerId ? { ...p, pos, ...extra } : p)),
	};
}

function own(
	state: GameState,
	spaceIndex: number,
	ownerId: string,
	patch: Partial<Ownership> = {},
): GameState {
	return {
		...state,
		ownership: {
			...state.ownership,
			[spaceIndex]: { ownerId, outposts: 0, starbase: false, mortgaged: false, ...patch },
		},
	};
}

function debt(
	state: GameState,
	playerId: string,
	creditorId: string | null,
	amount: number,
): GameState {
	return { ...state, pendingDebt: { playerId, creditorId, amount } };
}

function P(state: GameState, id: string): PlayerState {
	const p = state.players.find((x) => x.id === id);
	if (!p) throw new Error(`missing ${id}`);
	return p;
}

const types = (events: readonly { type: string }[]) => events.map((e) => e.type);

describe("bankruptcy & victory", () => {
	it("transfers credits and the estate (structures included) to the creditor", () => {
		let state = own(createGame(2), 22, "p1", { outposts: 2 });
		state = debt(place(state, "p1", 0, { credits: 5 }), "p1", "p2", 30);
		const { state: next, events } = declareBankruptcy(state);
		expect(P(next, "p1").bankrupt).toBe(true);
		expect(P(next, "p1").credits).toBe(0);
		expect(P(next, "p2").credits).toBe(STARTING_CREDITS + 5);
		expect(next.ownership[22]).toMatchObject({ ownerId: "p2", outposts: 2 });
		expect(next.pendingDebt).toBeNull();
		expect(events).toContainEqual({
			type: "bankrupt",
			playerId: "p1",
			creditorId: "p2",
			transferred: 5,
		});
	});

	it("releases the estate to unowned for bank debt (no creditor)", () => {
		let state = own(createGame(2), 22, "p1");
		state = debt(place(state, "p1", 0, { credits: 5 }), "p1", null, 30);
		const { state: next } = declareBankruptcy(state);
		expect(next.ownership[22]).toBeUndefined();
		expect(P(next, "p2").credits).toBe(STARTING_CREDITS);
	});

	it("fires victory exactly when one player remains", () => {
		const two = debt(place(createGame(2), "p1", 0, { credits: 5 }), "p1", "p2", 30);
		const { state: next, events } = declareBankruptcy(two);
		expect(next.winnerId).toBe("p2");
		expect(types(events)).toContain("game-over");
		const three = debt(place(createGame(3), "p1", 0, { credits: 5 }), "p1", "p2", 30);
		const after = declareBankruptcy(three).state;
		expect(after.winnerId).toBeNull();
		expect(after.players.filter((p) => !p.bankrupt)).toHaveLength(2);
	});

	it("refuses bankruptcy without pending debt", () => {
		expect(() => declareBankruptcy(createGame(2))).toThrow(/no pending debt/);
	});
});

describe("turn order", () => {
	it("skips eliminated players in turn order", () => {
		let state = place(createGame(3), "p2", 0, { bankrupt: true });
		state = endTurn(state).state; // 0 → skips 1 → 2
		expect(state.currentPlayerIndex).toBe(2);
		state = endTurn(state).state; // 2 → 0
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.turnCount).toBe(2);
		let four = place(createGame(4), "p2", 0, { bankrupt: true });
		four = place(four, "p4", 0, { bankrupt: true });
		expect(endTurn(four).state.currentPlayerIndex).toBe(2); // skips 1, lands on 2
	});
});
