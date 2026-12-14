/**
 * Milestone 3 Speed Modifier tests: Quick Start dealing, the Turn Limit
 * net-worth verdict, Hostile Takeover buyouts, Escape Thrusters play, and
 * the canonical netWorth/outpostsOwned helpers. Every roll injects exact
 * dice — fully deterministic.
 */
import { describe, expect, it } from "vitest";
import { QUICK_START_DEALS, TURN_LIMIT_ROUNDS } from "./board";
import { ESCAPE_THRUSTERS_KEY } from "./cards";
import { netWorth, outpostsOwned } from "./economy";
import {
	createGame,
	debugPlacePlayer,
	debugSetBuildings,
	debugSetCredits,
	debugSetMortgaged,
	debugSetOwner,
	debugSetTurn,
	endTurn,
	playEscapeThrusters,
	resolveCard,
	resolveTakeover,
	rollDiceAndMove,
} from "./game";
import type { GameState, SpeedModifiers } from "./types";

const ON: SpeedModifiers = { quickStart: true, turnLimit: true, hostileTakeover: true };
const roll = (state: GameState, a: number, b: number): GameState =>
	rollDiceAndMove(state, { dice: [a, b] });

/** Nova takes a harmless +2 turn (Venus is unowned → pass), handing back. */
const novaHarmlessTurn = (state: GameState): GameState => {
	const rolled = roll(state, 1, 1);
	return endTurn(rolled.pending?.kind === "buy" ? { ...rolled, pending: null } : rolled);
};

describe("Quick Start modifier", () => {
	it("deals 2 random unowned planets to each player at launch", () => {
		const state = createGame(4, { seed: 9, modifiers: { quickStart: true } });
		const ownedSpaces = state.ownership.owner
			.map((owner, index) => ({ owner, index }))
			.filter((entry) => entry.owner !== null);
		expect(ownedSpaces).toHaveLength(4 * QUICK_START_DEALS);
		// Every claimed space is distinct across the whole crew.
		expect(new Set(ownedSpaces.map((entry) => entry.index)).size).toBe(4 * QUICK_START_DEALS);

		// Every player holds exactly two distinct properties (never Galaxies).
		for (const player of state.players) {
			const holdings = state.ownership.owner
				.map((owner, index) => ({ owner, index }))
				.filter((entry) => entry.owner === player.id);
			expect(holdings).toHaveLength(QUICK_START_DEALS);
			// Two distinct planets — never duplicates, never Galaxies.
			expect(new Set(holdings.map((entry) => entry.index)).size).toBe(QUICK_START_DEALS);
			for (const entry of holdings) {
				expect(entry.index).not.toBe(3);
				expect(entry.index).not.toBe(10);
				expect(entry.index).not.toBe(17);
				expect(entry.index).not.toBe(24);
			}
		}
		expect(
			state.log.some((entry) => entry.kind === "system" && entry.message.includes("Quick Start")),
		).toBe(true);
	});

	it("is deterministic per seed", () => {
		const owners = (seed: number) =>
			createGame(3, { seed, modifiers: { quickStart: true } }).ownership.owner.join(",");
		expect(owners(5)).toBe(owners(5));
		expect(owners(5)).not.toBe(owners(6));
	});

	it("stays off by default — a standard match starts with an empty board", () => {
		const state = createGame(2, { seed: 1 });
		expect(state.modifiers).toEqual({
			quickStart: false,
			turnLimit: false,
			hostileTakeover: false,
		});
		expect(state.ownership.owner.every((owner) => owner === null)).toBe(true);
	});
});

describe("Turn Limit modifier", () => {
	/** Advance to round 20 with Vega holding Europa (net worth 1,740 vs 1,500). */
	const roundTwenty = (): GameState => {
		let state = createGame(2, { seed: 4, modifiers: { turnLimit: true } });
		state = debugSetOwner(state, 13, 1);
		return debugSetTurn(state, TURN_LIMIT_ROUNDS);
	};

	it("ends the match when the final round completes — highest net worth wins", () => {
		let state = roundTwenty();
		state = novaHarmlessTurn(state); // round still 20, Vega's turn
		expect(state.turn).toBe(TURN_LIMIT_ROUNDS);
		expect(state.phase).toBe("roll");

		state = novaHarmlessTurn(state); // Vega ends → round complete → verdict
		expect(state.phase).toBe("victory");
		expect(state.victoryBy).toBe("net-worth");
		expect(state.winner).toBe(1); // Vega: 1,500 + 240 (Europa)
		expect(state.log.some((entry) => entry.message.includes("Round limit reached"))).toBe(true);
	});

	it("scores net worth as credits + holdings (mortgaged at loan value, buildings at cost)", () => {
		let state = createGame(2, { seed: 4 });
		state = debugSetOwner(state, 1, 0); // Mercury 60
		state = debugSetOwner(state, 2, 0); // Venus 100 + 2 Outposts (200)
		state = debugSetBuildings(state, 2, 2);
		state = debugSetOwner(state, 3, 1); // Andromeda 200, mortgaged → 100
		state = debugSetMortgaged(state, 3, true);
		expect(netWorth(state, 0)).toBe(1500 + 60 + 100 + 200);
		expect(netWorth(state, 1)).toBe(1500 + 100);
	});

	it("counts a Starbase as 3 Outposts for per-Outpost rules", () => {
		let state = createGame(2, { seed: 4 });
		state = debugSetOwner(state, 1, 0);
		state = debugSetBuildings(state, 1, 4);
		expect(outpostsOwned(state, 0)).toBe(3);
		state = debugSetBuildings(state, 1, 2);
		expect(outpostsOwned(state, 0)).toBe(2);
	});

	it("declares a dead heat when net worths tie exactly", () => {
		// No holdings at all → both ships sit on 1,500 CR at the round limit.
		let state = createGame(2, { seed: 4, modifiers: { turnLimit: true } });
		state = debugSetTurn(state, TURN_LIMIT_ROUNDS);
		state = novaHarmlessTurn(state);
		state = novaHarmlessTurn(state);
		expect(state.winner).toBeNull();
		expect(state.victoryBy).toBe("net-worth");
		expect(state.log.some((entry) => entry.message.includes("dead heat"))).toBe(true);
	});

	it("does not cut matches short when the modifier is off", () => {
		let state = createGame(2, { seed: 4 });
		state = debugSetTurn(state, TURN_LIMIT_ROUNDS);
		state = novaHarmlessTurn(state);
		state = novaHarmlessTurn(state);
		expect(state.phase).toBe("roll");
		expect(state.turn).toBe(TURN_LIMIT_ROUNDS + 1);
		expect(state.winner).toBeNull();
	});

	it("keeps playing through mid-match rounds with the modifier on", () => {
		let state = createGame(2, { seed: 4, modifiers: { turnLimit: true } });
		state = debugSetTurn(state, TURN_LIMIT_ROUNDS - 1); // round 19
		state = novaHarmlessTurn(state); // → Vega, still round 19
		expect(state.turn).toBe(TURN_LIMIT_ROUNDS - 1);
		expect(state.phase).toBe("roll");
		state = novaHarmlessTurn(state); // Vega wraps → round 20, match continues
		expect(state.turn).toBe(TURN_LIMIT_ROUNDS);
		expect(state.phase).toBe("roll");
		expect(state.winner).toBeNull();
	});
});

describe("Hostile Takeover modifier", () => {
	/** Vega owns unbuilt Venus; Nova rolls onto it from Earth. */
	const ontoRivalVenus = (modifiers?: Partial<SpeedModifiers>): GameState => {
		let state = createGame(2, { seed: 2, modifiers });
		state = debugSetOwner(state, 2, 1);
		return roll(state, 1, 1); // Earth → Venus
	};

	it("offers a 2× buyout when landing on a rival's unbuilt planet", () => {
		const state = ontoRivalVenus({ hostileTakeover: true });
		expect(state.pending).toMatchObject({ kind: "takeover", space: 2, price: 200 });
	});

	it("seizing transfers credits to the owner and flips ownership", () => {
		const settled = resolveTakeover(ontoRivalVenus({ hostileTakeover: true }), "seize");
		expect(settled.pending).toBeNull();
		expect(settled.players[0]!.credits).toBe(1300);
		expect(settled.players[1]!.credits).toBe(1700);
		expect(settled.ownership.owner[2]).toBe(0);
		expect(
			settled.log.some(
				(entry) => entry.kind === "takeover" && entry.message.includes("seizes Venus"),
			),
		).toBe(true);
	});

	it("declining falls through to the rent toll", () => {
		const settled = resolveTakeover(ontoRivalVenus({ hostileTakeover: true }), "decline");
		expect(settled.pending).toBeNull();
		expect(settled.players[0]!.credits).toBe(1492); // Venus base rent 8
		expect(settled.players[1]!.credits).toBe(1508);
		expect(settled.log.some((entry) => entry.message.includes("declines to seize Venus"))).toBe(
			true,
		);
	});

	it("is never offered on built, mortgaged, or Galaxy holdings", () => {
		// Built planet → plain rent (Venus with 1 Outpost: 40 CR).
		let state = createGame(2, { seed: 2, modifiers: { hostileTakeover: true } });
		state = debugSetOwner(state, 2, 1);
		state = debugSetBuildings(state, 2, 1);
		state = roll(state, 1, 1);
		expect(state.pending).toBeNull();
		expect(state.players[0]!.credits).toBe(1460);

		// Mortgaged planet → no toll, no takeover.
		state = createGame(2, { seed: 2, modifiers: { hostileTakeover: true } });
		state = debugSetOwner(state, 2, 1);
		state = debugSetMortgaged(state, 2, true);
		state = roll(state, 1, 1);
		expect(state.pending).toBeNull();
		expect(state.players[0]!.credits).toBe(1500);

		// Galaxy → toll scales, no takeover (planets only).
		state = createGame(2, { seed: 2, modifiers: { hostileTakeover: true } });
		state = debugSetOwner(state, 3, 1);
		state = roll(state, 1, 2); // Earth → Andromeda
		expect(state.pending).toBeNull();
		expect(state.players[0]!.credits).toBe(1475); // 1 Galaxy toll: 25
	});

	it("stays off by default — rivals collect plain rent", () => {
		const state = ontoRivalVenus();
		expect(state.pending).toBeNull();
		expect(state.players[0]!.credits).toBe(1492);
		expect(state.players[1]!.credits).toBe(1508);
	});
});

describe("Escape Thrusters (keepable card)", () => {
	/** Nova holds Escape Thrusters, then gets captured on the Black Hole. */
	const thrustersInHandAndTrapped = (): GameState => {
		// Draw + keep the thrusters at space 11.
		let state = debugPlacePlayer(createGame(2, { seed: 7 }), 0, 9);
		state = rollDiceAndMove(state, {
			dice: [1, 1],
			forcedCard: { deck: "subspace-transmission", cardId: 1 },
		});
		state = resolveCard(state);
		expect(state.players[0]!.keptCards).toEqual([ESCAPE_THRUSTERS_KEY]);

		// Hand the turn to Vega (harmless pass on Venus), then trap Nova on 14.
		state = endTurn(state); // → Vega
		state = roll(state, 1, 1); // Vega 0 → 2 (Venus, unowned)
		state = endTurn({ ...state, pending: null }); // → Nova
		state = debugPlacePlayer(state, 0, 12);
		state = roll(state, 1, 1); // 12 + 2 = 14 → captured
		expect(state.players[0]!.inBlackHole).toBe(true);
		return state;
	};

	it("plays for a free escape and files back into the deck", () => {
		// Cycle to Nova's next trapped turn (roll phase): Vega drifts harmlessly.
		let state = endTurn(thrustersInHandAndTrapped()); // → Vega
		state = roll(state, 1, 1); // Vega 0 → 2 (Venus, unowned)
		state = endTurn({ ...state, pending: null }); // → Nova, roll phase
		const freed = playEscapeThrusters(state);
		expect(freed.players[0]!.inBlackHole).toBe(false);
		expect(freed.players[0]!.blackHoleTurns).toBe(0);
		expect(freed.players[0]!.keptCards).toEqual([]);
		expect(freed.players[0]!.credits).toBe(1500); // no fuel burned
		expect(freed.phase).toBe("roll"); // the freed ship may still roll
		// The card returns to the Subspace Transmission discard pile.
		expect(freed.decks["subspace-transmission"].discard).toContain(1);
		expect(freed.log.some((entry) => entry.message.includes("Escape Thrusters"))).toBe(true);

		// …and the freed ship moves normally.
		const moved = roll(freed, 1, 1);
		expect(moved.players[0]!.position).toBe(16);
	});

	it("refuses when not trapped, not held, or in the wrong phase", () => {
		const fresh = createGame(2, { seed: 7 });
		expect(() => playEscapeThrusters(fresh)).toThrowError(/not trapped/);

		// Cycle to Nova's next trapped turn (roll phase).
		let trapped = thrustersInHandAndTrapped();
		trapped = endTurn(trapped); // → Vega
		trapped = roll(trapped, 1, 1); // Vega 0 → 2 (Venus, unowned)
		trapped = endTurn({ ...trapped, pending: null }); // → Nova, roll phase

		// Drop the held card, then try to play it.
		const without = {
			...trapped,
			players: trapped.players.map((player) =>
				player.id === 0 ? { ...player, keptCards: [] } : player,
			),
		};
		expect(() => playEscapeThrusters(without)).toThrowError(/no Escape Thrusters/);

		// Wrong phase: end-turn while trapped.
		expect(() => playEscapeThrusters({ ...trapped, phase: "end-turn" })).toThrowError(
			/Cannot play Escape Thrusters during phase "end-turn"/,
		);
	});

	it("a trapped player with thrusters can still choose doubles instead", () => {
		// Cycle back around to Nova's next roll (Vega drifts harmlessly).
		let state = endTurn(thrustersInHandAndTrapped()); // → Vega
		state = roll(state, 1, 1); // Vega 0 → 2 (Venus, unowned)
		state = endTurn({ ...state, pending: null }); // → Nova, still trapped
		// Doubles escape works with the card still in hand.
		const freed = roll(state, 3, 3);
		expect(freed.players[0]!.inBlackHole).toBe(false);
		expect(freed.players[0]!.keptCards).toEqual([ESCAPE_THRUSTERS_KEY]);
		expect(freed.players[0]!.position).toBe(20);
	});
});

describe("liquidation from card debts", () => {
	it("opens a Bank debt when a card fee cannot be covered", () => {
		// Nova draws Antimatter (150 CR) with only 30 CR in hand.
		let state = debugPlacePlayer(createGame(2, { seed: 7 }), 0, 0);
		state = rollDiceAndMove(state, {
			dice: [2, 2], // 0 → 4, the Cosmic Anomaly space
			forcedCard: { deck: "cosmic-anomaly", cardId: 8 },
		});
		state = debugSetCredits(state, 0, 30);
		state = resolveCard(state);
		expect(state.pending).toMatchObject({
			kind: "liquidate",
			debt: 150,
			creditor: null,
			reason: "card",
		});
		expect(state.log.at(-1)?.message).toContain("liquidation required");
	});
});
