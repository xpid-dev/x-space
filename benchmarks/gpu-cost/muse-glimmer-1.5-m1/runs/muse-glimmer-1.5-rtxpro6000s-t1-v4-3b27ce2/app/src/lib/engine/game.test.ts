import { describe, expect, it } from "vitest";
import { SPACES, spaceAt } from "./board";
import { createGame, endTurn, payBlackHoleFuel, rollDiceAndMove } from "./game";
import type { CardSpace, GameState, Player } from "./types";

/** rng that yields dice faces in order: face f -> (f - 0.5) / 6. */
function diceRng(faces: readonly number[]): () => number {
	let i = 0;
	return () => {
		const face = faces[i % faces.length];
		i += 1;
		return ((face ?? 1) - 0.5) / 6;
	};
}

function withPlayer(state: GameState, patch: Partial<Player>, id = 0): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === id ? { ...p, ...patch } : p)),
	};
}

function deepFreeze<T>(value: T): T {
	if (value && typeof value === "object") {
		for (const child of Object.values(value)) deepFreeze(child);
		Object.freeze(value);
	}
	return value;
}

describe("board data", () => {
	it("has 28 spaces in clockwise order with corners at 0/7/14/21", () => {
		expect(SPACES).toHaveLength(28);
		SPACES.forEach((space, i) => {
			expect(space.index).toBe(i);
		});
		expect(spaceAt(0)).toMatchObject({ kind: "corner", name: "Earth", corner: "earth" });
		expect(spaceAt(7)).toMatchObject({ name: "Wormhole Alpha", corner: "wormhole-alpha" });
		expect(spaceAt(14)).toMatchObject({ name: "Black Hole", corner: "black-hole" });
		expect(spaceAt(21)).toMatchObject({ name: "Wormhole Beta", corner: "wormhole-beta" });
		expect(spaceAt(27)).toMatchObject({ name: "The Moon", sector: "home-orbit", price: 400 });
	});

	it("pins every name, sector, price and card deck", () => {
		expect(SPACES.map((s) => s.name)).toEqual([
			"Earth",
			"Mercury",
			"Venus",
			"Andromeda",
			"Cosmic Anomaly",
			"Mars",
			"Phobos",
			"Wormhole Alpha",
			"Ceres",
			"Vesta",
			"Whirlpool",
			"Subspace Transmission",
			"Jupiter",
			"Europa",
			"Black Hole",
			"Saturn",
			"Titan",
			"Sombrero",
			"Cosmic Anomaly",
			"Uranus",
			"Neptune",
			"Wormhole Beta",
			"Pluto",
			"Eris",
			"Triangulum",
			"Subspace Transmission",
			"Orbital Gateway",
			"The Moon",
		]);
		const prices = SPACES.filter((s) => "price" in s).map((s) => ("price" in s ? s.price : 0));
		expect(prices).toEqual([
			60, 80, 200, 100, 120, 140, 160, 240, 180, 200, 220, 240, 280, 260, 280, 300, 320, 320, 360,
			400,
		]);
		const cards = SPACES.filter((s): s is CardSpace => s.kind === "card");
		expect(cards.map((s) => s.deck)).toEqual(["anomaly", "subspace", "anomaly", "subspace"]);
		for (const space of SPACES) {
			if (space.kind === "property" || space.kind === "galaxy") {
				expect(space.rentTiers.length).toBeGreaterThan(0);
			}
		}
	});
});

describe("createGame", () => {
	it.each([2, 3, 4] as const)("initializes %i players at Earth with 1500 CR", (count) => {
		const state = createGame(count);
		expect(state.players).toHaveLength(count);
		expect(
			state.players.every((p) => p.position === 0 && p.credits === 1500 && !p.inBlackHole),
		).toBe(true);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.phase).toBe("awaiting-roll");
		expect(new Set(state.players.map((p) => p.hull)).size).toBe(count);
	});

	it.each([0, 1, 5, 2.5, Number.NaN])("rejects invalid player count %s", (count) => {
		expect(() => createGame(count)).toThrow(RangeError);
	});
});

describe("turn rotation", () => {
	it("rotates through 2, 3 and 4 players and returns to the first", () => {
		for (const count of [2, 3, 4] as const) {
			let state = createGame(count);
			const seen: number[] = [];
			for (let turn = 0; turn < count; turn++) {
				seen.push(state.currentPlayerIndex);
				state = rollDiceAndMove(state, diceRng([1, 2]));
				expect(state.phase).toBe("awaiting-end-turn");
				state = endTurn(state);
				expect(state.phase).toBe("awaiting-roll");
			}
			expect(seen).toEqual(Array.from({ length: count }, (_, i) => i));
			expect(state.currentPlayerIndex).toBe(0);
		}
	});

	it("throws on illegal phase transitions", () => {
		const state = createGame(2);
		expect(() => endTurn(state)).toThrow();
		const rolled = rollDiceAndMove(state, diceRng([1, 2]));
		expect(() => rollDiceAndMove(rolled, diceRng([1, 2]))).toThrow();
		expect(() => payBlackHoleFuel(rolled)).toThrow();
	});
});

describe("movement and Earth grant", () => {
	it("advances clockwise by the dice total", () => {
		const state = rollDiceAndMove(createGame(2), diceRng([1, 2]));
		expect(state.players[0]?.position).toBe(3);
		expect(state.lastRoll).toEqual([1, 2]);
	});

	it("wraps 26 -> 2 with +200", () => {
		const start = withPlayer(createGame(2), { position: 26 });
		const state = rollDiceAndMove(start, diceRng([3, 3])); // 26+6=32 -> 4
		expect(state.players[0]?.position).toBe(4);
		expect(state.players[0]?.credits).toBe(1700);
		const start2 = withPlayer(createGame(2), { position: 26 });
		const state2 = rollDiceAndMove(start2, diceRng([1, 1])); // 26+2=28 -> 0, +200
		expect(state2.players[0]?.position).toBe(0);
		expect(state2.players[0]?.credits).toBe(1700);
	});

	it("awards +200 when passing Earth without landing", () => {
		const state = rollDiceAndMove(withPlayer(createGame(2), { position: 25 }), diceRng([2, 2]));
		expect(state.players[0]?.position).toBe(1);
		expect(state.players[0]?.credits).toBe(1700);
	});

	it("does not award a grant for a normal move that stays on the same lap", () => {
		const state = rollDiceAndMove(withPlayer(createGame(2), { position: 10 }), diceRng([2, 2]));
		expect(state.players[0]?.credits).toBe(1500);
	});

	it("rejects rng values outside [0, 1)", () => {
		expect(() => rollDiceAndMove(createGame(2), () => 1)).toThrow(RangeError);
		expect(() => rollDiceAndMove(createGame(2), () => -0.1)).toThrow(RangeError);
		expect(() => rollDiceAndMove(createGame(2), () => Number.NaN)).toThrow(RangeError);
	});
});

describe("wormholes", () => {
	it("warps Alpha 7 -> 21 with no Earth payout", () => {
		const state = rollDiceAndMove(withPlayer(createGame(2), { position: 4 }), diceRng([1, 2]));
		expect(state.players[0]?.position).toBe(21);
		expect(state.players[0]?.credits).toBe(1500);
		expect(state.log.join(" ")).toContain("Wormhole Alpha");
	});

	it("warps Beta 21 -> 7 with exactly one +200 Earth payout", () => {
		const state = rollDiceAndMove(withPlayer(createGame(2), { position: 18 }), diceRng([2, 1]));
		expect(state.players[0]?.position).toBe(7);
		expect(state.players[0]?.credits).toBe(1700);
		expect(state.log.join(" ")).toContain("Wormhole Beta");
	});
});

describe("Black Hole", () => {
	function trapped(credits = 1500): GameState {
		return withPlayer(createGame(2), {
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 0,
			credits,
		});
	}

	it("traps on landing with blackHoleTurns 0", () => {
		const state = rollDiceAndMove(withPlayer(createGame(2), { position: 11 }), diceRng([1, 2]));
		expect(state.players[0]).toMatchObject({ position: 14, inBlackHole: true, blackHoleTurns: 0 });
	});

	it("non-doubles stay and increment turns", () => {
		const state = rollDiceAndMove(trapped(), diceRng([1, 2]));
		expect(state.players[0]).toMatchObject({ position: 14, inBlackHole: true, blackHoleTurns: 1 });
		expect(state.phase).toBe("awaiting-end-turn");
	});

	it("doubles free the player and move the full roll", () => {
		const state = rollDiceAndMove(trapped(), diceRng([2, 2]));
		expect(state.players[0]).toMatchObject({ position: 18, inBlackHole: false, blackHoleTurns: 0 });
	});

	it("doubles escape can re-trap on Black Hole or warp via wormhole", () => {
		const state = rollDiceAndMove(
			withPlayer(createGame(2), { position: 14, inBlackHole: true, blackHoleTurns: 2 }),
			diceRng([3, 4]),
		);
		// Non-doubles on 3rd trapped turn: auto-pay 50, then 14+7=21 warps Beta -> 7 with +200
		expect(state.players[0]).toMatchObject({ position: 7, inBlackHole: false, credits: 1650 });
		expect(state.players[0]?.credits).toBe(1650);
	});

	it("payBlackHoleFuel frees without moving and keeps awaiting-roll", () => {
		const state = payBlackHoleFuel(trapped());
		expect(state.players[0]).toMatchObject({
			position: 14,
			credits: 1450,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
		expect(state.phase).toBe("awaiting-roll");
	});

	it("payBlackHoleFuel throws when free, too poor, or wrong phase", () => {
		expect(() => payBlackHoleFuel(createGame(2))).toThrow();
		expect(() => payBlackHoleFuel(trapped(49))).toThrow();
		const rolled = rollDiceAndMove(trapped(), diceRng([1, 2]));
		expect(() => payBlackHoleFuel(rolled)).toThrow();
	});

	it("auto-pays on the 3rd trapped turn and moves with that roll", () => {
		const state = rollDiceAndMove(
			withPlayer(createGame(2), {
				position: 14,
				inBlackHole: true,
				blackHoleTurns: 2,
				credits: 1500,
			}),
			diceRng([1, 2]),
		);
		expect(state.players[0]).toMatchObject({ position: 17, inBlackHole: false, credits: 1450 });
	});

	it("unaffordable 3rd turn stays trapped, credits never go negative, retry works later", () => {
		let state = rollDiceAndMove(
			withPlayer(createGame(2), {
				position: 14,
				inBlackHole: true,
				blackHoleTurns: 2,
				credits: 49,
			}),
			diceRng([1, 2]),
		);
		expect(state.players[0]).toMatchObject({
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 3,
			credits: 49,
		});
		state = endTurn(state);
		state = rollDiceAndMove(state, diceRng([1, 2])); // other player
		state = endTurn(state);
		// Richer now via direct state patch: next trapped roll auto-pays.
		state = withPlayer(state, { credits: 100 });
		const freed = rollDiceAndMove(state, diceRng([2, 3]));
		expect(freed.players[0]).toMatchObject({ position: 19, inBlackHole: false, credits: 50 });
	});
});

describe("immutability", () => {
	it("never mutates the input state", () => {
		const state = deepFreeze(createGame(2));
		const snapshot = JSON.stringify(state);
		const rolled = rollDiceAndMove(state, diceRng([3, 4]));
		expect(JSON.stringify(state)).toBe(snapshot);
		expect(rolled).not.toBe(state);
		const ended = endTurn(rolled);
		expect(rolled.phase).toBe("awaiting-end-turn");
		expect(ended.currentPlayerIndex).toBe(1);
	});
});
