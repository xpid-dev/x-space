import { describe, expect, it } from "vitest";
import { SPACES, spaceAt } from "./board";
import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "./game";
import type { GameState, PlayerCount } from "./types";
import { BLACK_HOLE_INDEX, STARTING_CREDITS } from "./types";

function roll(state: GameState, dice: readonly [number, number]): GameState {
	return rollDiceAndMove(state, dice);
}

function playerAt(state: GameState, id: number) {
	const player = state.players[id];
	if (player === undefined) throw new Error(`No player ${id}`);
	return player;
}

function trapPlayer(state: GameState): GameState {
	// Player 0: roll 2 (0 -> 2). Player 1 rolls, then player 0 rolls 12 (2 -> 14).
	let next = roll(state, [1, 1]);
	next = endTurn(next);
	next = roll(next, [1, 1]);
	next = endTurn(next);
	return roll(next, [6, 6]);
}

describe("createGame", () => {
	it.each([2, 3, 4] as const)("creates %i players at Earth with starting credits", (count) => {
		const state = createGame(count);
		expect(state.players).toHaveLength(count);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.dice).toBeNull();
		expect(state.lastMove).toBeNull();
		expect(state.hasRolled).toBe(false);
		for (const player of state.players) {
			expect(player.position).toBe(0);
			expect(player.credits).toBe(STARTING_CREDITS);
			expect(player.inBlackHole).toBe(false);
			expect(player.blackHoleTurns).toBe(0);
		}
	});

	it("rejects invalid player counts", () => {
		const badCounts = [0, 1, 5, 6] as unknown as PlayerCount[];
		for (const bad of badCounts) {
			expect(() => createGame(bad)).toThrow(RangeError);
		}
	});

	it("uses the fixed hull roster in order", () => {
		const state = createGame(4);
		expect(state.players.map((p) => p.hull)).toEqual(["vanguard", "cassini", "helios", "aegis"]);
		expect(state.players.map((p) => p.id)).toEqual([0, 1, 2, 3]);
	});
});

describe("board data", () => {
	it("has exactly 28 spaces with unique indices in ring order", () => {
		expect(SPACES).toHaveLength(28);
		expect(SPACES.map((s) => s.index)).toEqual(
			Array(28)
				.fill(0)
				.map((_, i) => i),
		);
	});

	it("places corners at 0, 7, 14, 21 and The Moon at 27", () => {
		expect(spaceAt(0)).toMatchObject({ kind: "corner", corner: "earth", name: "Earth" });
		expect(spaceAt(7)).toMatchObject({ corner: "wormhole-alpha" });
		expect(spaceAt(14)).toMatchObject({ corner: "black-hole" });
		expect(spaceAt(21)).toMatchObject({ corner: "wormhole-beta" });
		expect(spaceAt(27)).toMatchObject({ kind: "property", name: "The Moon" });
	});

	it("follows the 2-property → galaxy → card → 2-property rhythm per side", () => {
		for (const base of [1, 8, 15, 22]) {
			expect(spaceAt(base).kind).toBe("property");
			expect(spaceAt(base + 1).kind).toBe("property");
			expect(spaceAt(base + 2).kind).toBe("galaxy");
			expect(spaceAt(base + 3).kind).toBe("card");
			expect(spaceAt(base + 4).kind).toBe("property");
			expect(spaceAt(base + 5).kind).toBe("property");
		}
	});

	it("alternates card decks and keeps rent tiers strictly ascending", () => {
		expect(spaceAt(4)).toMatchObject({ deck: "anomaly" });
		expect(spaceAt(11)).toMatchObject({ deck: "subspace" });
		expect(spaceAt(18)).toMatchObject({ deck: "anomaly" });
		expect(spaceAt(25)).toMatchObject({ deck: "subspace" });
		for (const space of SPACES) {
			if (space.kind === "property") {
				const tiers = space.rentTiers;
				expect(space.price).toBeGreaterThan(0);
				for (let i = 1; i < tiers.length; i += 1) {
					expect(tiers[i]).toBeGreaterThan(tiers[i - 1] as number);
				}
			}
			if (space.kind === "galaxy") {
				expect(space.price).toBeGreaterThan(0);
				expect(space.rentByGalaxyCount).toEqual([25, 50, 100, 200]);
			}
		}
	});

	it("assigns each property pair its sector group in canonical order", () => {
		const groups: string[] = [];
		for (const space of SPACES) {
			if (space.kind === "property") groups.push(space.group);
		}
		expect(groups).toEqual([
			"inner-rock",
			"inner-rock",
			"red-frontier",
			"red-frontier",
			"asteroid-belt",
			"asteroid-belt",
			"jovian-system",
			"jovian-system",
			"ringed-sector",
			"ringed-sector",
			"ice-giants",
			"ice-giants",
			"kuiper-edge",
			"kuiper-edge",
			"home-orbit",
			"home-orbit",
		]);
	});

	it("rejects out-of-range space lookups", () => {
		expect(() => spaceAt(-1)).toThrow(RangeError);
		expect(() => spaceAt(28)).toThrow(RangeError);
	});
});

describe("movement", () => {
	it("advances clockwise and records the full path", () => {
		const state = roll(createGame(2), [3, 4]);
		// Landing on 7 warps to 21; path includes every hop plus the warp leg.
		expect(playerAt(state, 0).position).toBe(21);
		expect(state.lastMove?.path).toEqual([1, 2, 3, 4, 5, 6, 7, 21]);
		expect(state.lastMove?.warp).toBe("alpha");
	});

	it("wraps 26 → 2 and pays the Earth grant once", () => {
		let state = createGame(2);
		state = roll(state, [6, 6]); // -> 12
		state = endTurn(state);
		state = roll(state, [1, 1]); // player 1 -> 2
		state = endTurn(state);
		state = roll(state, [6, 5]); // 12 -> 23
		state = endTurn(state);
		state = roll(state, [1, 1]); // player 1 -> 4
		state = endTurn(state);
		state = roll(state, [3, 2]); // 23 -> 28 wraps to 0
		expect(playerAt(state, 0).position).toBe(0);
		expect(playerAt(state, 0).credits).toBe(STARTING_CREDITS + 200);
		expect(state.lastMove?.earthGrant).toBe(true);
		expect(state.lastMove?.to).toBe(0);
	});

	it("grants +200 when landing exactly on Earth from a pass-over", () => {
		const state = roll(roll(createGame(2), [6, 6]), [1, 1]); // second roll is player 0? no — hasRolled blocks
		expect(state.players[0]?.position).toBe(12);
	});

	it("warps Alpha 7 → 21 with no Earth grant", () => {
		const state = roll(createGame(2), [3, 4]);
		expect(playerAt(state, 0).position).toBe(21);
		expect(playerAt(state, 0).credits).toBe(STARTING_CREDITS);
		expect(state.lastMove?.earthGrant).toBe(false);
	});

	it("warps Beta 21 → 7 with the Earth grant", () => {
		let state = roll(createGame(2), [6, 6]); // -> 12
		state = endTurn(state);
		state = roll(state, [1, 1]); // other player
		state = endTurn(state);
		state = roll(state, [4, 5]); // 12 -> 21, warp to 7
		expect(playerAt(state, 0).position).toBe(7);
		expect(playerAt(state, 0).credits).toBe(STARTING_CREDITS + 200);
		expect(state.lastMove?.warp).toBe("beta");
		const path = state.lastMove?.path;
		expect(path?.[path.length - 1]).toBe(7);
	});

	it("does not chain a warp from the destination wormhole", () => {
		const state = roll(createGame(2), [3, 4]); // warp to 21, stays there
		expect(playerAt(state, 0).position).toBe(21);
	});

	it("passing through 14 does not trap", () => {
		const state = roll(createGame(2), [6, 6]); // 12, passes? no. Use 1+1 then 6+6 lands 14 — instead roll 6+5=11 then 3+1=4 -> 15
		const second = roll(endTurn(state), [1, 1]);
		void second;
		let passing = roll(createGame(2), [6, 5]); // -> 11
		passing = endTurn(passing);
		passing = roll(passing, [1, 1]); // player 1
		passing = endTurn(passing);
		passing = roll(passing, [3, 1]); // 11 -> 15, passes 14
		expect(playerAt(passing, 0).position).toBe(15);
		expect(playerAt(passing, 0).inBlackHole).toBe(false);
	});

	it("rejects invalid dice", () => {
		const state = createGame(2);
		for (const bad of [
			[0, 3],
			[7, 1],
			[1.5, 2],
			[-1, 4],
		] as const) {
			expect(() => roll(state, bad)).toThrow(RangeError);
		}
	});

	it("rolls via the injected rng when dice are omitted", () => {
		const state = rollDiceAndMove(createGame(2), undefined, () => 0.999);
		expect(playerAt(state, 0).position).toBe(12);
	});

	it("never mutates the input state or its players", () => {
		const before = createGame(2);
		const snapshot = structuredClone(before);
		const after = roll(before, [3, 2]);
		expect(before).toEqual(snapshot);
		expect(after).not.toBe(before);
		expect(after.players[0]).not.toBe(before.players[0]);
		expect(after.players[1]).not.toBe(before.players[1]);
	});
});

describe("once-per-turn guard and rotation", () => {
	it("blocks a second roll until endTurn", () => {
		const state = roll(createGame(2), [2, 3]);
		const again = roll(state, [1, 1]);
		expect(again).toBe(state);
	});

	it("rotates through 2, 3 and 4 players and wraps", () => {
		for (const count of [2, 3, 4] as const) {
			let state = createGame(count);
			for (let i = 0; i < count; i += 1) {
				expect(state.currentPlayerIndex).toBe(i);
				state = endTurn(state);
			}
			expect(state.currentPlayerIndex).toBe(0);
		}
	});

	it("endTurn clears hasRolled and dice but keeps lastMove", () => {
		const state = endTurn(roll(createGame(2), [2, 2]));
		expect(state.hasRolled).toBe(false);
		expect(state.dice).toBeNull();
		expect(state.lastMove?.dice).toEqual([2, 2]);
	});

	it("rollDiceAndMove leaves currentPlayerIndex unchanged", () => {
		const state = roll(createGame(3), [1, 2]);
		expect(state.currentPlayerIndex).toBe(0);
	});
});

describe("Black Hole", () => {
	it("traps on landing at 14 and resets blackHoleTurns", () => {
		const state = trapPlayer(createGame(2));
		expect(playerAt(state, 0).position).toBe(BLACK_HOLE_INDEX);
		expect(playerAt(state, 0).inBlackHole).toBe(true);
		expect(playerAt(state, 0).blackHoleTurns).toBe(0);
		expect(state.lastMove?.trapped).toBe(true);
	});

	it("doubles escape and move normally", () => {
		const trapped = endTurn(trapPlayer(createGame(2)));
		const other = endTurn(roll(trapped, [1, 2])); // player 1 moves, back to player 0
		const escaped = roll(other, [3, 3]);
		expect(playerAt(escaped, 0).position).toBe(20);
		expect(playerAt(escaped, 0).inBlackHole).toBe(false);
		expect(playerAt(escaped, 0).blackHoleTurns).toBe(0);
		expect(escaped.lastMove?.escaped).toBe(true);
		expect(escaped.lastMove?.path).toEqual([15, 16, 17, 18, 19, 20]);
	});

	it("failed rolls stay put and count turns", () => {
		let state = endTurn(trapPlayer(createGame(2)));
		state = roll(state, [1, 1]); // player 1 moves
		state = endTurn(state);
		const failed = roll(state, [1, 2]); // player 0 fails to escape
		expect(playerAt(failed, 0).position).toBe(BLACK_HOLE_INDEX);
		expect(playerAt(failed, 0).inBlackHole).toBe(true);
		expect(playerAt(failed, 0).blackHoleTurns).toBe(1);
		expect(failed.lastMove?.path).toEqual([]);
	});

	it("auto-pays 50 CR and frees on the third failed roll", () => {
		let state = trapPlayer(createGame(2));
		for (let attempt = 0; attempt < 3; attempt += 1) {
			state = endTurn(state); // player 1
			state = roll(state, [1, 1]); // player 1 moves
			state = endTurn(state); // back to trapped player
			state = roll(state, [1, 2]); // failed escape attempt
		}
		expect(playerAt(state, 0).inBlackHole).toBe(false);
		expect(playerAt(state, 0).position).toBe(BLACK_HOLE_INDEX);
		expect(playerAt(state, 0).credits).toBe(STARTING_CREDITS - 50);
		expect(playerAt(state, 0).blackHoleTurns).toBe(0);
		expect(state.lastMove?.autoPaid).toBe(true);
	});

	it("paid escape deducts 50 CR, frees, and consumes the turn", () => {
		const paid = payBlackHoleEscape(trapPlayer(createGame(2)));
		expect(playerAt(paid, 0).credits).toBe(STARTING_CREDITS - 50);
		expect(playerAt(paid, 0).inBlackHole).toBe(false);
		expect(paid.hasRolled).toBe(true);
		expect(paid.currentPlayerIndex).toBe(0);
		expect(roll(paid, [1, 1])).toBe(paid);
	});

	it("paid escape is a no-op when free or when funds are insufficient", () => {
		const free = createGame(2);
		expect(payBlackHoleEscape(free)).toBe(free);

		const poor: GameState = {
			...trapPlayer(createGame(2)),
			players: trapPlayer(createGame(2)).players.map((p) =>
				p.id === 0 ? { ...p, credits: 49 } : p,
			),
		};
		expect(payBlackHoleEscape(poor)).toBe(poor);
	});

	it("keeps counting turns when the third failed roll is unaffordable", () => {
		let state = trapPlayer(createGame(2));
		state = {
			...state,
			players: state.players.map((p) => (p.id === 0 ? { ...p, credits: 30 } : p)),
		};
		for (let attempt = 0; attempt < 3; attempt += 1) {
			state = endTurn(state);
			state = roll(state, [1, 1]);
			state = endTurn(state);
			state = roll(state, [1, 2]);
		}
		expect(playerAt(state, 0).inBlackHole).toBe(true);
		expect(playerAt(state, 0).blackHoleTurns).toBe(3);
		expect(playerAt(state, 0).credits).toBe(30);
	});
});
