import { describe, expect, it } from "vitest";
import { BOARD, spaceAt } from "./board";
import { seededRng } from "./cards";
import {
	acceptTakeover,
	acknowledgeCard,
	auctionDropOut,
	createGame,
	declineTakeover,
	defaultPlayerConfigs,
	endTurn,
	passProperty,
	payBlackHoleEscape,
	rollDiceAndMove,
} from "./game";
import { EARTH_GRANT, type GameState, type Player, STARTING_CREDITS } from "./types";

function deepFreeze<T>(value: T): T {
	if (value && typeof value === "object") {
		for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
		Object.freeze(value);
	}
	return value;
}

function withPlayer(state: GameState, patch: Partial<Player>, index = 0): GameState {
	return {
		...state,
		players: state.players.map((p, i) => (i === index ? { ...p, ...patch } : p)),
	};
}

function roll(state: GameState, d1: number, d2: number): GameState {
	return rollDiceAndMove(state, [d1, d2]);
}

describe("board data", () => {
	it("has 28 spaces with corners at 0/7/14/21 and the Moon at 27", () => {
		expect(BOARD).toHaveLength(28);
		expect(BOARD[0]).toMatchObject({ kind: "corner", corner: "earth", name: "Earth" });
		expect(BOARD[7]).toMatchObject({ kind: "corner", corner: "wormhole-alpha" });
		expect(BOARD[14]).toMatchObject({ kind: "corner", corner: "black-hole" });
		expect(BOARD[21]).toMatchObject({ kind: "corner", corner: "wormhole-beta" });
		expect(BOARD[27]).toMatchObject({ kind: "property", name: "The Moon", price: 400 });
		expect(BOARD.map((s) => s.index)).toEqual(Array.from({ length: 28 }, (_, i) => i));
	});

	it("has 16 properties, 4 galaxies, 2 anomaly and 2 subspace cards", () => {
		expect(BOARD.filter((s) => s.kind === "property")).toHaveLength(16);
		expect(BOARD.filter((s) => s.kind === "galaxy")).toHaveLength(4);
		expect(BOARD.filter((s) => s.kind === "card" && s.deck === "anomaly")).toHaveLength(2);
		expect(BOARD.filter((s) => s.kind === "card" && s.deck === "subspace")).toHaveLength(2);
	});

	it("keeps property prices monotonic by group", () => {
		const prices = BOARD.filter((s) => s.kind === "property").map((s) => s.price);
		expect([...prices].sort((a, b) => a - b)).toEqual(prices);
		expect(prices[0]).toBe(60);
	});

	it("gives every purchasable space rent tiers", () => {
		for (const s of BOARD) {
			if (s.kind === "property" || s.kind === "galaxy") {
				expect(s.rentTiers.outposts).toHaveLength(3);
				expect(s.rentTiers.starbase).toBeGreaterThan(s.rentTiers.base);
			}
		}
	});
});

describe("createGame", () => {
	it.each([2, 3, 4])("creates %i players at Earth with starting credits", (count) => {
		const state = createGame(count);
		expect(state.players).toHaveLength(count);
		expect(state.players.map((p) => p.position)).toEqual(Array(count).fill(0));
		expect(state.players.map((p) => p.credits)).toEqual(Array(count).fill(STARTING_CREDITS));
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.phase).toBe("awaitingRoll");
		expect(state.lastRoll).toBeNull();
		expect(new Set(state.players.map((p) => p.hull)).size).toBe(count);
	});

	it.each([0, 1, 5, -2, 2.5])("rejects invalid player count %s", (count) => {
		expect(() => createGame(count)).toThrow(RangeError);
	});
});

describe("rotation", () => {
	it("rotates 2, 3 and 4 players and wraps", () => {
		for (const count of [2, 3, 4]) {
			let state = createGame(count);
			for (let turn = 0; turn < count * 2; turn += 1) {
				expect(state.currentPlayerIndex).toBe(turn % count);
				let moved = roll(state, 1, 2);
				if (moved.phase === "awaitingBuy" && moved.pendingAction?.kind === "buy") {
					moved = passProperty(moved, moved.pendingAction.spaceIndex);
					while (moved.phase === "awaitingAuction") moved = auctionDropOut(moved);
				}
				state = endTurn(moved);
			}
		}
	});

	it("endTurn is a no-op while awaiting a roll", () => {
		const state = createGame(2);
		expect(endTurn(state)).toBe(state);
	});
});

describe("movement and Earth grant", () => {
	it("advances clockwise and records steps", () => {
		const state = roll(createGame(2), 1, 2);
		expect(state.players[0]?.position).toBe(3);
		// Landing on unowned galaxy 3 prompts a buy decision.
		expect(state.phase).toBe("awaitingBuy");
		expect(state.pendingAction).toEqual({ kind: "buy", spaceIndex: 3 });
		expect(state.lastRoll).toEqual([1, 2]);
		expect(state.lastMove?.steps).toEqual([1, 2, 3]);
	});

	it("wraps 26 + 4 to 2 and pays Earth once", () => {
		const start = withPlayer(createGame(2), { position: 26 });
		const state = roll(start, 2, 2);
		expect(state.players[0]?.position).toBe(2);
		expect(state.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(state.lastMove?.passedEarth).toBe(true);
		expect(state.lastMove?.steps).toEqual([27, 0, 1, 2]);
	});

	it("pays Earth exactly once when landing on it", () => {
		const start = withPlayer(createGame(2), { position: 25 });
		const state = roll(start, 2, 1);
		expect(state.players[0]?.position).toBe(0);
		expect(state.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
	});

	it("does not pay Earth on a plain move", () => {
		const state = roll(createGame(2), 1, 2);
		expect(state.players[0]?.credits).toBe(STARTING_CREDITS);
		expect(state.lastMove?.passedEarth).toBe(false);
	});

	it("is a no-op when not awaiting a roll, but validates dice first", () => {
		const state = roll(createGame(2), 1, 2);
		expect(roll(state, 1, 2)).toBe(state);
		expect(() => roll(state, 0, 2)).toThrow(RangeError);
	});

	it.each([
		[0, 1],
		[7, 1],
		[1, 7],
		[2.5, 2],
		[-1, 3],
	])("rejects invalid dice %s,%s", (a, b) => {
		expect(() => roll(createGame(2), a, b)).toThrow(RangeError);
	});

	it("requires dice or an injected rng", () => {
		expect(() => rollDiceAndMove(createGame(2))).toThrow(RangeError);
		const state = rollDiceAndMove(createGame(2), undefined, () => 0.99);
		expect(state.players[0]?.position).toBe(12);
	});
});

describe("wormholes", () => {
	it("Alpha 7 warps forward 14 to 21 with no Earth grant", () => {
		const state = roll(createGame(2), 3, 4);
		expect(state.players[0]?.position).toBe(21);
		expect(state.players[0]?.credits).toBe(STARTING_CREDITS);
		expect(state.lastMove).toMatchObject({ warpedFrom: 7, finalPosition: 21, passedEarth: false });
	});

	it("Beta 21 warps to 7 and pays Earth once", () => {
		const start = withPlayer(createGame(2), { position: 12 });
		const state = roll(start, 4, 5);
		expect(state.players[0]?.position).toBe(7);
		expect(state.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(state.lastMove).toMatchObject({ warpedFrom: 21, finalPosition: 7, passedEarth: true });
	});

	it("never chains warps and pays at most once (26 + 9 -> 7 -> 21)", () => {
		const start = withPlayer(createGame(2), { position: 26 });
		const state = roll(start, 4, 5);
		expect(state.players[0]?.position).toBe(21);
		expect(state.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
	});

	it("does not trigger a warp when passing through a wormhole", () => {
		const start = withPlayer(createGame(2), { position: 5 });
		const state = roll(start, 2, 2);
		expect(state.players[0]?.position).toBe(9);
		expect(state.lastMove?.warpedFrom).toBeUndefined();
	});
});

describe("black hole", () => {
	function trapped(): GameState {
		return withPlayer(createGame(2), { position: 14, inBlackHole: true, blackHoleTurns: 0 });
	}

	it("landing on 14 traps with turns reset to 0", () => {
		const start = withPlayer(createGame(2), { position: 12 });
		const state = roll(start, 1, 1);
		expect(state.players[0]).toMatchObject({
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 0,
		});
	});

	it("doubles escape and resolve the landing (card space draws)", () => {
		const state = roll(trapped(), 2, 2);
		expect(state.players[0]).toMatchObject({ inBlackHole: false, blackHoleTurns: 0 });
		expect(state.lastMove?.escaped).toBe(true);
		expect(state.lastMove?.steps).toEqual([15, 16, 17, 18]);
		// Sector 18 is a Cosmic Anomaly: the escape resolves into a card draw.
		expect(state.phase).toBe("awaitingCard");
		expect(state.lastCardDraw).toMatchObject({ deck: "anomaly", playerId: "p0" });
		expect(acknowledgeCard(state).phase).toBe("awaitingEndTurn");
	});

	it("non-doubles stay trapped and increment turns", () => {
		const state = roll(trapped(), 1, 2);
		expect(state.players[0]).toMatchObject({ position: 14, inBlackHole: true, blackHoleTurns: 1 });
		expect(state.phase).toBe("awaitingEndTurn");
		expect(state.lastMove?.steps).toEqual([]);
	});

	it("third failed roll auto-pays 50 and releases without moving", () => {
		let state = withPlayer(trapped(), { blackHoleTurns: 2 });
		state = roll(state, 1, 2);
		expect(state.players[0]).toMatchObject({
			position: 14,
			inBlackHole: false,
			blackHoleTurns: 0,
			credits: STARTING_CREDITS - 50,
		});
	});

	it("third failed roll with insufficient credits stays trapped at turns=3", () => {
		let state = withPlayer(trapped(), { blackHoleTurns: 2, credits: 49 });
		state = roll(state, 1, 2);
		expect(state.players[0]).toMatchObject({ inBlackHole: true, blackHoleTurns: 3, credits: 49 });
		// A later failed roll at turns=3 retries auto-pay once affordable.
		const retry = roll(withPlayer(trapped(), { blackHoleTurns: 3, credits: 60 }), 1, 2);
		expect(retry.players[0]).toMatchObject({ inBlackHole: false, credits: 10 });
	});

	it("manual pay releases and keeps awaitingRoll; guards apply", () => {
		const state = payBlackHoleEscape(trapped());
		expect(state.players[0]).toMatchObject({
			inBlackHole: false,
			credits: STARTING_CREDITS - 50,
		});
		expect(state.phase).toBe("awaitingRoll");
		// Untrapped / unaffordable / wrong phase are no-ops.
		const fresh = createGame(2);
		expect(payBlackHoleEscape(fresh)).toBe(fresh);
		const poor = withPlayer(trapped(), { credits: 49 });
		expect(payBlackHoleEscape(poor)).toBe(poor);
		const rolled = roll(trapped(), 1, 2);
		expect(payBlackHoleEscape(rolled)).toBe(rolled);
		expect(() => payBlackHoleEscape(trapped(), -1)).toThrow(RangeError);
	});
});

describe("player configs", () => {
	it("defaults to the fleet table and validates counts", () => {
		expect(defaultPlayerConfigs(3).map((c) => c.hull)).toEqual(["vanguard", "cassini", "helios"]);
		expect(() => defaultPlayerConfigs(1)).toThrow(RangeError);
	});
	it("applies custom names, hulls and colors; blank names fall back", () => {
		const s = createGame(2, {
			configs: [
				{ name: "  ", hull: "aegis", color: "#123456" },
				{ name: "KIRA", hull: "helios", color: "" },
			],
		});
		expect(s.players[0]).toMatchObject({ name: "AEGIS-4", hull: "aegis", color: "#123456" });
		expect(s.players[1]).toMatchObject({ name: "KIRA", hull: "helios", color: "#4fe3a5" });
	});
	it("rejects wrong config length, duplicate hulls and unknown hulls", () => {
		expect(() => createGame(2, { configs: defaultPlayerConfigs(3) })).toThrow(RangeError);
		expect(() =>
			createGame(2, {
				configs: [
					{ name: "A", hull: "vanguard", color: "#fff" },
					{ name: "B", hull: "vanguard", color: "#000" },
				],
			}),
		).toThrow(RangeError);
		expect(() =>
			createGame(2, {
				configs: [
					{ name: "A", hull: "nope" as never, color: "#fff" },
					{ name: "B", hull: "cassini", color: "#000" },
				],
			}),
		).toThrow(RangeError);
	});
	it("modifiers default to all off with round 1 and fresh decks", () => {
		const s = createGame(2);
		expect(s.modifiers).toEqual({ quickStart: false, turnLimit: false, hostileTakeover: false });
		expect(s.round).toBe(1);
		expect(s.decks.anomaly.drawPile).toHaveLength(14);
		expect(s.decks.subspace.drawPile).toHaveLength(14);
	});
});

describe("Quick Start", () => {
	it("deals 2 distinct unowned properties per player, free", () => {
		const s = createGame(4, { modifiers: { quickStart: true }, rng: seededRng(5) });
		const owned = Object.entries(s.ownership);
		expect(owned).toHaveLength(8);
		expect(new Set(owned.map(([k]) => Number(k))).size).toBe(8);
		for (const [key, o] of owned) {
			expect(spaceAt(Number(key)).kind).toBe("property");
			expect(o).toMatchObject({ upgradeLevel: 0, mortgaged: false });
		}
		for (const p of s.players) {
			expect(owned.filter(([, o]) => o.ownerId === p.id)).toHaveLength(2);
			expect(p.credits).toBe(STARTING_CREDITS);
		}
	});
	it("is deterministic given rng and off by default", () => {
		const a = createGame(2, { modifiers: { quickStart: true }, rng: seededRng(9) });
		const b = createGame(2, { modifiers: { quickStart: true }, rng: seededRng(9) });
		expect(a.ownership).toEqual(b.ownership);
		expect(createGame(2).ownership).toEqual({});
	});
});

describe("Turn Limit", () => {
	function advance(state: GameState): GameState {
		const rolled = rollDiceAndMove(state, [1, 1]);
		if (rolled.phase === "awaitingCard") return endTurn(acknowledgeCard(rolled));
		if (rolled.phase === "awaitingBuy") {
			let passed = passProperty(
				rolled,
				rolled.pendingAction?.kind === "buy" ? rolled.pendingAction.spaceIndex : 0,
			);
			while (passed.phase === "awaitingAuction") passed = auctionDropOut(passed);
			return endTurn(passed);
		}
		return endTurn(rolled);
	}
	it("increments the round when wrapping to player 0", () => {
		let s = createGame(2, { modifiers: { turnLimit: true } });
		s = advance(s);
		expect(s.round).toBe(1);
		s = advance(s);
		expect(s.round).toBe(2);
	});
	it("ends at round 21 with the highest net worth winner", () => {
		let s = createGame(2, { modifiers: { turnLimit: true } });
		// Give p1 a permanent net-worth lead.
		s = { ...s, players: s.players.map((p, i) => (i === 1 ? { ...p, credits: 9999 } : p)) };
		for (let turn = 0; turn < 40 && s.phase !== "gameOver"; turn += 1) s = advance(s);
		expect(s.phase).toBe("gameOver");
		expect(s.round).toBe(21);
		expect(s.winnerId).toBe("p1");
	});
	it("breaks net-worth ties by lowest player index", () => {
		const s: GameState = {
			...createGame(3, { modifiers: { turnLimit: true } }),
			currentPlayerIndex: 2,
			phase: "awaitingEndTurn",
			round: 20,
		};
		const done = endTurn(s);
		expect(done.phase).toBe("gameOver");
		expect(done.round).toBe(21);
		expect(done.winnerId).toBe("p0");
	});
	it("without the modifier the round counter still advances but never ends the game", () => {
		let s = createGame(2);
		for (let turn = 0; turn < 44; turn += 1) s = advance(s);
		expect(s.phase).toBe("awaitingRoll");
		expect(s.round).toBeGreaterThan(20);
	});
});

describe("Hostile Takeover", () => {
	function ownedByP1(index: number, level: 0 | 1 | 2 | 3 | 4 = 0, mortgaged = false): GameState {
		return {
			...createGame(2, { modifiers: { hostileTakeover: true } }),
			ownership: { [index]: { ownerId: "p1", upgradeLevel: level, mortgaged } },
		};
	}
	it("prompts on an un-upgraded unmortgaged opponent property, taking precedence over rent", () => {
		const s = rollDiceAndMove(ownedByP1(2), [1, 1]); // p0 lands on Venus (p1)
		expect(s.phase).toBe("awaitingTakeover");
		expect(s.pendingAction).toEqual({ kind: "takeover", spaceIndex: 2, ownerId: "p1" });
		expect(s.players[0]?.credits).toBe(STARTING_CREDITS);
	});
	it("accept transfers ownership for 2x price; decline gives no rent", () => {
		const prompted = rollDiceAndMove(ownedByP1(2), [1, 1]);
		const accepted = acceptTakeover(prompted, 2);
		expect(accepted.ownership[2]?.ownerId).toBe("p0");
		expect(accepted.players[0]?.credits).toBe(STARTING_CREDITS - 160);
		expect(accepted.players[1]?.credits).toBe(STARTING_CREDITS + 160);
		expect(accepted.phase).toBe("awaitingEndTurn");
		const declined = declineTakeover(prompted, 2);
		expect(declined.players[0]?.credits).toBe(STARTING_CREDITS);
		expect(declined.players[1]?.credits).toBe(STARTING_CREDITS);
		expect(declined.ownership[2]?.ownerId).toBe("p1");
	});
	it("falls back to rent when unaffordable", () => {
		let s = ownedByP1(2);
		s = { ...s, players: s.players.map((p, i) => (i === 0 ? { ...p, credits: 100 } : p)) };
		const landed = rollDiceAndMove(s, [1, 1]);
		expect(landed.phase).toBe("awaitingEndTurn");
		expect(landed.lastRent).toMatchObject({ amount: 40, ownerId: "p1" });
	});
	it("does not prompt for upgraded, mortgaged or galaxy spaces", () => {
		expect(rollDiceAndMove(ownedByP1(2, 1), [1, 1]).phase).toBe("awaitingEndTurn");
		expect(rollDiceAndMove(ownedByP1(2, 0, true), [1, 1]).phase).toBe("awaitingEndTurn");
		expect(rollDiceAndMove(ownedByP1(3), [1, 2]).phase).toBe("awaitingEndTurn");
	});
	it("is off by default: opponent landing pays rent", () => {
		const s = {
			...createGame(2),
			ownership: { 2: { ownerId: "p1", upgradeLevel: 0 as const, mortgaged: false } },
		};
		expect(rollDiceAndMove(s, [1, 1]).lastRent?.amount).toBe(40);
	});
});

describe("immutability", () => {
	it("never mutates a frozen input state", () => {
		const start = deepFreeze(createGame(2));
		const moved = roll(start, 3, 4);
		expect(moved.players[0]?.position).toBe(21);
		expect(start.players[0]?.position).toBe(0);
		const frozenMoved = deepFreeze(moved);
		expect(endTurn(frozenMoved).currentPlayerIndex).toBe(1);
		expect(frozenMoved.currentPlayerIndex).toBe(0);
		const frozenTrapped = deepFreeze(
			withPlayer(createGame(2), { position: 14, inBlackHole: true }),
		);
		expect(payBlackHoleEscape(frozenTrapped).players[0]?.credits).toBe(STARTING_CREDITS - 50);
		expect(frozenTrapped.players[0]?.credits).toBe(STARTING_CREDITS);
	});
});
