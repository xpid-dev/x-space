/**
 * Space Monopoly — deterministic engine unit tests (docs/2-milestone-poc.md §4).
 * Every roll consumes an injected rng built from explicit die faces, so results are exact.
 */
import { describe, expect, it } from "vitest";
import { spaceAt } from "./board";
import { buildCost } from "./economy";
import {
	auctionDrop,
	buildUpgrade,
	buyProperty,
	createGame,
	declareBankruptcy,
	declinePrompt,
	endTurn,
	mortgageProperty,
	payDebt,
	rollDice,
	rollDiceAndMove,
	sellUpgrade,
} from "./game";
import { mulberry32 } from "./rng";
import type { GameState, OwnedTile, Player, PlayerCount, Rng } from "./types";
import {
	BLACK_HOLE_AUTO_ESCAPE_TURNS,
	BLACK_HOLE_INDEX,
	BOARD_SIZE,
	EARTH_GRANT,
	EARTH_INDEX,
	FUEL_COST,
	STARTING_CREDITS,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
} from "./types";

/** Rng that yields exact die faces in order (cycling), mid-bin so floor() is exact. */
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

/** Build a state with given ring positions / credits / ownership for scenario setup. */
function scenarioState(
	count: PlayerCount,
	overrides: readonly {
		position?: number;
		credits?: number;
		inBlackHole?: boolean;
		blackHoleTurns?: number;
		bankrupt?: boolean;
	}[],
	ownership: Readonly<Record<number, OwnedTile>> = {},
	currentPlayerIndex = 0,
): GameState {
	const base = createGame(count);
	const players = base.players.map((player, index) => {
		const override = overrides[index] ?? {};
		return {
			...player,
			position: override.position ?? player.position,
			credits: override.credits ?? player.credits,
			inBlackHole: override.inBlackHole ?? false,
			blackHoleTurns: override.blackHoleTurns ?? 0,
			bankrupt: override.bankrupt ?? false,
		};
	});
	return { ...base, players, ownership, currentPlayerIndex };
}

function activePlayer(state: GameState): Player {
	const player = state.players[state.currentPlayerIndex];
	if (!player) {
		throw new Error("no active player");
	}
	return player;
}

/** Resolve any landing decision by passing (keeps M1 rotation/movement scenarios
 * prompt-free). M7: declining a claim opens an Orbital Auction — every bidder drops
 * out so the sector stays unowned and the turn can end. */
function passDecision(state: GameState): GameState {
	if (state.phase !== "decision") {
		return state;
	}
	// Already mid-auction (the engine opened one on landing) — just drain the bidders.
	let current = state.prompt?.kind === "auction" ? state : declinePrompt(state);
	while (current.auction !== null) {
		current = auctionDrop(current, current.auction.toActId);
	}
	return current;
}

describe("createGame", () => {
	for (const count of [2, 3, 4] as const) {
		it(`initializes ${count} commanders at Earth with the canonical reserve`, () => {
			const state = createGame(count);
			expect(state.players).toHaveLength(count);
			expect(state.currentPlayerIndex).toBe(0);
			expect(state.phase).toBe("awaiting-roll");
			expect(state.round).toBe(1);
			for (const player of state.players) {
				expect(player.position).toBe(EARTH_INDEX);
				expect(player.credits).toBe(STARTING_CREDITS);
				expect(player.inBlackHole).toBe(false);
				expect(player.blackHoleTurns).toBe(0);
			}
		});
	}

	it("assigns distinct hulls and liveries to every seat", () => {
		const state = createGame(4);
		const hulls = new Set(state.players.map((player) => player.hull));
		const liveries = new Set(state.players.map((player) => player.livery));
		expect(hulls.size).toBe(4);
		expect(liveries.size).toBe(4);
	});
});

describe("rollDice", () => {
	it("is deterministic for a seeded rng", () => {
		const a = rollDice(mulberry32(42));
		const b = rollDice(mulberry32(42));
		expect(a).toEqual(b);
		expect(a.dice[0]).toBeGreaterThanOrEqual(1);
		expect(a.total).toBeLessThanOrEqual(12);
	});

	it("detects doubles", () => {
		expect(rollDice(diceRng([3, 3])).doubles).toBe(true);
		expect(rollDice(diceRng([3, 4])).doubles).toBe(false);
	});
});

describe("turn rotation (2/3/4 players)", () => {
	for (const count of [2, 3, 4] as const) {
		it(`rotates ${count} commanders and increments the round on wrap`, () => {
			let state = createGame(count);
			const order: number[] = [];
			for (let turn = 0; turn < count * 2; turn += 1) {
				order.push(state.currentPlayerIndex);
				state = passDecision(rollDiceAndMove(state, diceRng([2, 3])).state);
				state = endTurn(state);
				expect(state.phase).toBe("awaiting-roll");
			}
			expect(order).toEqual(Array.from({ length: count * 2 }, (_, turn) => turn % count));
			expect(state.round).toBe(3);
		});
	}
});

describe("movement & Earth grant", () => {
	it("advances the active player clockwise by the roll total and offers the buy decision", () => {
		const result = rollDiceAndMove(createGame(2), diceRng([2, 3]));
		expect(activePlayer(result.state).position).toBe(5);
		expect(result.events.path).toEqual([1, 2, 3, 4, 5]);
		expect(result.events.landed).toBe(5);
		expect(result.events.passedEarth).toBe(false);
		expect(activePlayer(result.state).credits).toBe(STARTING_CREDITS);
		// Mars (5) is unowned and affordable → the engine pauses on a mandatory buy prompt.
		expect(result.state.phase).toBe("decision");
		expect(result.state.prompt).toEqual({ kind: "buy", spaceIndex: 5 });
		// M7: declining sends the sector to Orbital Auction; dropping out leaves it unowned.
		const auctioned = declinePrompt(result.state);
		expect(auctioned.prompt).toEqual({ kind: "auction", spaceIndex: 5 });
		expect(auctioned.auction?.activeBidders).toEqual([0, 1]);
		const settled = passDecision(auctioned);
		expect(settled.phase).toBe("awaiting-end");
		expect(settled.prompt).toBeNull();
		expect(settled.ownership[5]).toBeUndefined();
	});

	it("pays exactly +200 when wrapping 26 → 3 (passing Earth once)", () => {
		const state = scenarioState(2, [{ position: 26 }]);
		const result = rollDiceAndMove(state, diceRng([2, 3]));
		expect(activePlayer(result.state).position).toBe(3);
		expect(result.events.path).toEqual([27, 0, 1, 2, 3]);
		expect(result.events.passedEarth).toBe(true);
		expect(activePlayer(result.state).credits).toBe(STARTING_CREDITS + EARTH_GRANT);
	});

	it("pays exactly once when landing on Earth (not doubled)", () => {
		const state = scenarioState(2, [{ position: 26 }]);
		const result = rollDiceAndMove(state, diceRng([1, 1]));
		expect(activePlayer(result.state).position).toBe(EARTH_INDEX);
		expect(activePlayer(result.state).credits).toBe(STARTING_CREDITS + EARTH_GRANT);
	});

	it("never pays for passing Earth-less flights", () => {
		const state = scenarioState(2, [{ position: 12 }]);
		const result = rollDiceAndMove(state, diceRng([6, 6]));
		expect(activePlayer(result.state).position).toBe(24);
		expect(activePlayer(result.state).credits).toBe(STARTING_CREDITS);
	});

	it("rejects rolls outside the awaiting-roll phase", () => {
		const state = rollDiceAndMove(createGame(2), diceRng([1, 2])).state;
		expect(() => rollDiceAndMove(state, diceRng([1, 2]))).toThrow();
		expect(() => endTurn(createGame(2))).toThrow();
	});
});

describe("wormholes (landing-only triggers)", () => {
	it("warps 7 → 21 with no Earth payout", () => {
		const state = scenarioState(2, [{ position: 0 }]);
		const result = rollDiceAndMove(state, diceRng([3, 4]));
		expect(result.events.landed).toBe(WORMHOLE_BETA_INDEX);
		expect(result.events.warp).toEqual({ from: WORMHOLE_ALPHA_INDEX, to: WORMHOLE_BETA_INDEX });
		expect(result.events.passedEarth).toBe(false);
		expect(activePlayer(result.state).position).toBe(WORMHOLE_BETA_INDEX);
		expect(activePlayer(result.state).credits).toBe(STARTING_CREDITS);
	});

	it("warps 21 → 7 with exactly one +200 Earth payout", () => {
		const state = scenarioState(2, [{ position: 9 }]);
		const result = rollDiceAndMove(state, diceRng([6, 6]));
		expect(result.events.landed).toBe(WORMHOLE_ALPHA_INDEX);
		expect(result.events.warp).toEqual({ from: WORMHOLE_BETA_INDEX, to: WORMHOLE_ALPHA_INDEX });
		expect(result.events.passedEarth).toBe(true);
		expect(activePlayer(result.state).position).toBe(WORMHOLE_ALPHA_INDEX);
		expect(activePlayer(result.state).credits).toBe(STARTING_CREDITS + EARTH_GRANT);
	});

	it("does not trigger when merely passing a wormhole", () => {
		const throughAlpha = rollDiceAndMove(scenarioState(2, [{ position: 5 }]), diceRng([1, 3]));
		expect(activePlayer(throughAlpha.state).position).toBe(9);
		expect(throughAlpha.events.warp).toBeNull();

		const throughBeta = rollDiceAndMove(scenarioState(2, [{ position: 19 }]), diceRng([1, 3]));
		expect(activePlayer(throughBeta.state).position).toBe(23);
		expect(throughBeta.events.warp).toBeNull();
	});

	it("does not trap when passing the Black Hole", () => {
		const result = rollDiceAndMove(scenarioState(2, [{ position: 12 }]), diceRng([2, 2]));
		expect(activePlayer(result.state).position).toBe(16);
		expect(activePlayer(result.state).inBlackHole).toBe(false);
		expect(result.events.trapped).toBe(false);
	});
});

describe("black hole trap & escape", () => {
	it("traps on landing: inBlackHole set, turns reset, no further movement", () => {
		const result = rollDiceAndMove(scenarioState(2, [{ position: 12 }]), diceRng([1, 1]));
		expect(activePlayer(result.state).position).toBe(BLACK_HOLE_INDEX);
		expect(activePlayer(result.state).inBlackHole).toBe(true);
		expect(activePlayer(result.state).blackHoleTurns).toBe(0);
		expect(result.events.trapped).toBe(true);
	});

	it("doubles free the ship and move it from Sector 14", () => {
		const trapped = scenarioState(2, [{ position: BLACK_HOLE_INDEX, inBlackHole: true }]);
		const result = rollDiceAndMove(trapped, diceRng([3, 3]));
		expect(activePlayer(result.state).inBlackHole).toBe(false);
		expect(activePlayer(result.state).position).toBe((BLACK_HOLE_INDEX + 6) % BOARD_SIZE);
		expect(activePlayer(result.state).credits).toBe(STARTING_CREDITS);
		expect(result.events.escaped).toEqual({ method: "doubles" });
	});

	it("non-doubles burn 50 CR fuel and move the ship", () => {
		const trapped = scenarioState(2, [{ position: BLACK_HOLE_INDEX, inBlackHole: true }]);
		const result = rollDiceAndMove(trapped, diceRng([1, 2]));
		expect(activePlayer(result.state).inBlackHole).toBe(false);
		expect(activePlayer(result.state).credits).toBe(STARTING_CREDITS - FUEL_COST);
		expect(activePlayer(result.state).position).toBe(BLACK_HOLE_INDEX + 3);
		expect(result.events.escaped).toEqual({ method: "fuel" });
	});

	it("holds when fuel is unaffordable and counts the trapped turn", () => {
		const trapped = scenarioState(2, [
			{ position: BLACK_HOLE_INDEX, inBlackHole: true, credits: FUEL_COST - 1 },
		]);
		const result = rollDiceAndMove(trapped, diceRng([2, 5]));
		expect(activePlayer(result.state).inBlackHole).toBe(true);
		expect(activePlayer(result.state).blackHoleTurns).toBe(1);
		expect(activePlayer(result.state).position).toBe(BLACK_HOLE_INDEX);
		expect(activePlayer(result.state).credits).toBe(FUEL_COST - 1);
		expect(result.events.held).toBe(true);
	});

	it(`auto-frees on turn ${BLACK_HOLE_AUTO_ESCAPE_TURNS} without charging the commander`, () => {
		const trapped = scenarioState(2, [
			{
				position: BLACK_HOLE_INDEX,
				inBlackHole: true,
				credits: 10,
				blackHoleTurns: BLACK_HOLE_AUTO_ESCAPE_TURNS - 1,
			},
		]);
		const result = rollDiceAndMove(trapped, diceRng([1, 2]));
		expect(activePlayer(result.state).inBlackHole).toBe(false);
		expect(activePlayer(result.state).credits).toBe(10);
		expect(activePlayer(result.state).position).toBe(BLACK_HOLE_INDEX + 3);
		expect(result.events.escaped).toEqual({ method: "timeout" });
	});

	it("counts consecutive held turns toward the auto-escape threshold", () => {
		const state = scenarioState(2, [
			{ position: BLACK_HOLE_INDEX, inBlackHole: true, credits: 0, blackHoleTurns: 1 },
		]);
		const result = rollDiceAndMove(state, diceRng([2, 5]));
		expect(activePlayer(result.state).inBlackHole).toBe(true);
		expect(activePlayer(result.state).blackHoleTurns).toBe(2);
		expect(activePlayer(result.state).position).toBe(BLACK_HOLE_INDEX);
	});
});

describe("immutability & log", () => {
	it("never mutates the input state", () => {
		const state = createGame(3);
		const snapshot = structuredClone(state);
		rollDiceAndMove(state, diceRng([4, 4]));
		expect(state).toEqual(snapshot);
	});

	it("appends dispatch-voice lines to the mission log", () => {
		const result = rollDiceAndMove(createGame(2), diceRng([3, 4]));
		const log = result.state.log;
		expect(log.length).toBeGreaterThan(1);
		expect(log[log.length - 1]).toContain("VANGUARD-1");
	});
});

describe("board data invariants", () => {
	it("has 28 uniquely named spaces with the canonical corners", () => {
		expect(spaceAt(0).name).toBe("Earth");
		expect(spaceAt(WORMHOLE_ALPHA_INDEX).name).toBe("Wormhole Alpha");
		expect(spaceAt(BLACK_HOLE_INDEX).name).toBe("Black Hole");
		expect(spaceAt(WORMHOLE_BETA_INDEX).name).toBe("Wormhole Beta");
		expect(spaceAt(27).name).toBe("The Moon");
		const names = new Set<string>();
		for (let index = 0; index < BOARD_SIZE; index += 1) {
			const space = spaceAt(index);
			expect(space.index).toBe(index);
			names.add(space.name + String(space.index));
		}
		expect(names.size).toBe(BOARD_SIZE);
	});

	it("prices every property with a 5-tier rent schedule and every galaxy with a price", () => {
		for (let index = 0; index < BOARD_SIZE; index += 1) {
			const space = spaceAt(index);
			if (space.kind === "property") {
				expect(space.price).toBeGreaterThan(0);
				expect(space.rentTiers).toHaveLength(5);
				expect(space.rentTiers[0]).toBeGreaterThan(0);
				for (const tier of space.rentTiers) {
					expect(Number.isInteger(tier)).toBe(true);
				}
			} else if (space.kind === "galaxy") {
				expect(space.price).toBeGreaterThan(0);
			}
		}
	});
});

// —————————————————————————————————————————————————————————————
// Milestone 2 — economy & upgrades (docs/3-milestone-economy.md)
// —————————————————————————————————————————————————————————————

function own(ownerId: number, outposts: OwnedTile["outposts"] = 0, mortgaged = false): OwnedTile {
	return { ownerId, outposts, mortgaged };
}

/** Craft a mid-liquidation state (decision phase + liquidation prompt) without rolling. */
function liquidationState(
	overrides: readonly { credits?: number }[],
	ownership: Readonly<Record<number, OwnedTile>>,
	debt = 83,
	creditorId = 1,
): GameState {
	const base = scenarioState(
		2,
		overrides.map((o) => ({ ...o })),
		ownership,
	);
	return {
		...base,
		phase: "decision",
		prompt: { kind: "liquidation", debt, creditorId },
	};
}

describe("M2 property purchasing & ownership", () => {
	it("claims an unowned affordable tile and records ownership", () => {
		const result = rollDiceAndMove(createGame(2), diceRng([2, 3]));
		expect(result.state.prompt).toEqual({ kind: "buy", spaceIndex: 5 });
		const bought = buyProperty(result.state);
		expect(bought.phase).toBe("awaiting-end");
		expect(bought.prompt).toBeNull();
		expect(bought.ownership[5]).toEqual({ ownerId: 0, outposts: 0, mortgaged: false });
		expect(activePlayer(bought).credits).toBe(STARTING_CREDITS - 100);
		expect(bought.log[bought.log.length - 1]).toContain("claimed Mars");
	});

	it("declining a claim opens an Orbital Auction; an all-drop leaves the sector unowned", () => {
		const result = rollDiceAndMove(createGame(2), diceRng([2, 3]));
		const declined = declinePrompt(result.state);
		// M7 (docs/8 §1): the decline no longer quietly leaves the sector unowned —
		// it opens an auction among every solvent commander, starting at 10% of list.
		expect(declined.phase).toBe("decision");
		expect(declined.prompt).toEqual({ kind: "auction", spaceIndex: 5 });
		expect(declined.auction).not.toBeNull();
		expect(declined.auction?.startingBid).toBe(10); // Mars list 100 → 10% = 10 CR
		expect(declined.auction?.toActId).toBe(0);
		expect(declined.ownership[5]).toBeUndefined();
		expect(declined.log[declined.log.length - 1]).toContain("ORBITAL AUCTION");
		// Both commanders drop → the sector stays unowned and the turn resumes.
		const dropped = auctionDrop(auctionDrop(declined, 0), 1);
		expect(dropped.phase).toBe("awaiting-end");
		expect(dropped.prompt).toBeNull();
		expect(dropped.auction).toBeNull();
		expect(dropped.ownership[5]).toBeUndefined();
		expect(dropped.log[dropped.log.length - 1]).toContain("stays unowned");
	});

	it("an unaffordable claim goes to open auction instead of skipping the sector", () => {
		const state = scenarioState(2, [{ credits: 50 }]);
		const result = rollDiceAndMove(state, diceRng([3, 3]));
		// M7 reversal: the old "cannot claim — insufficient credits, turn ends" branch
		// now opens an Orbital Auction (the poor commander can still bid the low open).
		expect(result.state.prompt).toEqual({ kind: "auction", spaceIndex: 6 });
		expect(result.state.phase).toBe("decision");
		expect(result.state.log.join(" ")).toContain("cannot claim Phobos");
		expect(result.state.auction?.spaceIndex).toBe(6);
		const settled = passDecision(result.state);
		expect(settled.phase).toBe("awaiting-end");
		expect(settled.ownership[6]).toBeUndefined();
	});

	it("rejects buy/decline actions outside their pending prompt", () => {
		expect(() => buyProperty(createGame(2))).toThrow();
		const noPrompt = { ...createGame(2), phase: "decision" as const, prompt: null };
		expect(() => buyProperty(noPrompt)).toThrow();
		expect(() => declinePrompt(noPrompt)).toThrow();
		const liquidation = liquidationState([{}], {});
		expect(() => buyProperty(liquidation)).toThrow();
		expect(() => declinePrompt(liquidation)).toThrow();
	});
});

describe("M2 rent & transfers", () => {
	it("transfers base rent automatically on landing on a rival tile", () => {
		const state = scenarioState(2, [{}], { 5: own(1) });
		const result = rollDiceAndMove(state, diceRng([2, 3]));
		expect(result.state.phase).toBe("awaiting-end");
		expect(result.state.prompt).toBeNull();
		expect(activePlayer(result.state).credits).toBe(STARTING_CREDITS - 17);
		expect(result.state.players[1]?.credits).toBe(STARTING_CREDITS + 17);
		expect(result.state.log.join(" ")).toContain("rent transferred to CASSINI-2");
	});

	it("doubles rent under the System Bonus color pair", () => {
		const state = scenarioState(2, [{}], { 1: own(1), 2: own(1) });
		const result = rollDiceAndMove(state, diceRng([1, 1]));
		expect(activePlayer(result.state).credits).toBe(STARTING_CREDITS - 26); // Venus 13 × 2
	});

	it("scales rent by Outpost and Starbase tiers", () => {
		const outpost = rollDiceAndMove(scenarioState(2, [{}], { 5: own(1, 2) }), diceRng([2, 3]));
		expect(activePlayer(outpost.state).credits).toBe(STARTING_CREDITS - 200);
		const starbase = rollDiceAndMove(scenarioState(2, [{}], { 5: own(1, 4) }), diceRng([2, 3]));
		// Mars 100 → base 17; starbase tier = round(100/6 × 40) = 667.
		expect(activePlayer(starbase.state).credits).toBe(STARTING_CREDITS - 667);
	});

	it("scales galaxy rent by the galaxies the owner controls", () => {
		const state = scenarioState(2, [{ position: 12 }], { 3: own(1), 17: own(1) });
		const result = rollDiceAndMove(state, diceRng([2, 3]));
		expect(result.events.landed).toBe(17);
		expect(activePlayer(result.state).credits).toBe(STARTING_CREDITS - 50);
	});

	it("charges no rent on mortgaged holdings", () => {
		const state = scenarioState(2, [{}], { 5: own(1, 0, true) });
		const result = rollDiceAndMove(state, diceRng([2, 3]));
		expect(activePlayer(result.state).credits).toBe(STARTING_CREDITS);
		expect(result.state.players[1]?.credits).toBe(STARTING_CREDITS);
		expect(result.state.log.join(" ")).toContain("no rent due");
	});

	it("charges rent on a black-hole escape landing (landing-only rule extended)", () => {
		const state = scenarioState(
			2,
			[{ position: BLACK_HOLE_INDEX, inBlackHole: true, credits: 100 }],
			{ 17: own(1) },
		);
		const result = rollDiceAndMove(state, diceRng([1, 2]));
		expect(result.events.escaped).toEqual({ method: "fuel" });
		expect(result.events.landed).toBe(17);
		// Sombrero is a galaxy: rent = GALAXY_RENT[1 owned] = 25.
		expect(activePlayer(result.state).credits).toBe(100 - FUEL_COST - 25);
		expect(result.state.players[1]?.credits).toBe(STARTING_CREDITS + 25);
	});
});

describe("M2 on-landing upgrades", () => {
	it("offers an upgrade prompt on an own buildable tile and constructs an Outpost", () => {
		const result = rollDiceAndMove(scenarioState(2, [{}], { 5: own(0) }), diceRng([2, 3]));
		expect(result.state.prompt).toEqual({ kind: "upgrade", spaceIndex: 5 });
		const built = buildUpgrade(result.state);
		expect(built.ownership[5]).toEqual({ ownerId: 0, outposts: 1, mortgaged: false });
		expect(activePlayer(built).credits).toBe(STARTING_CREDITS - 100);
		expect(built.log[built.log.length - 1]).toContain("raised an Outpost at Mars");
	});

	it("never prompts on own galaxies (planets/moons only)", () => {
		const result = rollDiceAndMove(scenarioState(2, [{}], { 3: own(0) }), diceRng([1, 2]));
		expect(result.state.prompt).toBeNull();
		expect(result.state.phase).toBe("awaiting-end");
	});

	it("withholds the prompt at 3 Outposts without the pair, then unlocks the Starbase with it", () => {
		const blocked = rollDiceAndMove(scenarioState(2, [{}], { 5: own(0, 3) }), diceRng([2, 3]));
		expect(blocked.state.prompt).toBeNull();

		const unlocked = rollDiceAndMove(
			scenarioState(2, [{}], { 5: own(0, 3), 6: own(0) }),
			diceRng([2, 3]),
		);
		expect(unlocked.state.prompt).toEqual({ kind: "upgrade", spaceIndex: 5 });
		const built = buildUpgrade(unlocked.state);
		expect(built.ownership[5]?.outposts).toBe(4);
		expect(built.log[built.log.length - 1]).toContain("Starbase online at Mars");
	});

	it("withholds the upgrade prompt when credits cannot cover the build cost", () => {
		// REV-2 regression: an unaffordable build must never raise a prompt whose forward
		// action buildUpgrade would reject (dead control / uncaught throw in the UI).
		const mars = spaceAt(5);
		if (mars.kind !== "property") {
			throw new Error("board data changed — update the REV-2 regression scenario");
		}
		const poor = scenarioState(2, [{ credits: buildCost(mars) - 1 }], { 5: own(0) });
		const result = rollDiceAndMove(poor, diceRng([2, 3]));
		expect(result.state.prompt).toBeNull();
		expect(result.state.phase).toBe("awaiting-end");
		expect(result.state.log[result.state.log.length - 1]).toContain("insufficient credits");
	});

	it("rejects illegal builds: cap, missing pair, foreign tile, wrong phase", () => {
		const capped = liquidationState([{}], { 5: own(0, 4), 6: own(0) });
		const cappedUpgrade = { ...capped, prompt: { kind: "upgrade" as const, spaceIndex: 5 } };
		expect(() => buildUpgrade(cappedUpgrade)).toThrow(/Starbase already online/);

		const noPair = { ...capped, prompt: { kind: "upgrade" as const, spaceIndex: 5 } };
		const noPairState = { ...noPair, ownership: { 5: own(0, 3) } };
		expect(() => buildUpgrade(noPairState)).toThrow(/full color pair/);

		const foreign = { ...capped, prompt: { kind: "upgrade" as const, spaceIndex: 5 } };
		expect(() => buildUpgrade({ ...foreign, ownership: { 5: own(1) } })).toThrow();

		expect(() => buildUpgrade(createGame(2))).toThrow();
	});
});

describe("M2 liquidation & bankruptcy", () => {
	/** P0 (50 CR) lands on CASSINI-2's Moon (27): 83 CR rent is unpayable. */
	function unpayable(): GameState {
		return rollDiceAndMove(
			scenarioState(2, [{ position: 25, credits: 50 }], { 27: own(1), 1: own(0), 2: own(0) }),
			diceRng([1, 1]),
		).state;
	}

	it("raises a liquidation prompt and freezes every other action", () => {
		const state = unpayable();
		expect(state.prompt).toEqual({ kind: "liquidation", debt: 83, creditorId: 1 });
		expect(state.phase).toBe("decision");
		expect(() => rollDiceAndMove(state, diceRng([1, 1]))).toThrow();
		expect(() => endTurn(state)).toThrow();
		expect(() => payDebt(state)).toThrow(/Insufficient credits/);
	});

	it("settles the debt after mortgaging assets at 50%", () => {
		let state = unpayable();
		state = mortgageProperty(state, 1); // Mercury 60 → +30
		expect(activePlayer(state).credits).toBe(80);
		state = mortgageProperty(state, 2); // Venus 80 → +40
		expect(activePlayer(state).credits).toBe(120);
		const paid = payDebt(state);
		expect(activePlayer(paid).credits).toBe(120 - 83);
		expect(paid.players[1]?.credits).toBe(STARTING_CREDITS + 83);
		expect(paid.prompt).toBeNull();
		expect(paid.phase).toBe("awaiting-end");
		expect(paid.ownership[1]?.mortgaged).toBe(true);
	});

	it("sells infrastructure tiers back one at a time at 50% (Starbase → 3 Outposts)", () => {
		let state = liquidationState([{ credits: 50 }], { 5: own(0, 4) });
		state = sellUpgrade(state, 5);
		expect(state.ownership[5]?.outposts).toBe(3);
		expect(activePlayer(state).credits).toBe(100); // Mars 100 → 50% refund
		expect(state.log[state.log.length - 1]).toContain("decommissioned the Starbase");
		state = sellUpgrade(state, 5);
		expect(state.ownership[5]?.outposts).toBe(2);
		expect(activePlayer(state).credits).toBe(150);
	});

	it("refuses illegal sales and mortgages", () => {
		const state = liquidationState([{ credits: 50 }], { 5: own(0, 2), 3: own(0) });
		expect(() => sellUpgrade(state, 3)).toThrow(/planetary infrastructure/); // galaxy
		expect(() => sellUpgrade(state, 27)).toThrow(); // unowned
		expect(() => mortgageProperty(state, 5)).toThrow(/Decommission infrastructure/);
		expect(() => mortgageProperty(state, 27)).toThrow(/do not control/);
		const mortgaged = mortgageProperty(liquidationState([{ credits: 50 }], { 1: own(0) }), 1);
		expect(() => mortgageProperty(mortgaged, 1)).toThrow(/already mortgaged/);
	});

	it("mortgages galaxies too (no structures, price-based 50%)", () => {
		const state = mortgageProperty(liquidationState([{ credits: 50 }], { 3: own(0) }), 3);
		expect(activePlayer(state).credits).toBe(150);
		expect(state.ownership[3]?.mortgaged).toBe(true);
	});

	it("eliminates the bankrupt commander, transfers holdings, and declares victory", () => {
		const state = unpayable();
		const out = declareBankruptcy(state);
		const eliminated = out.players[0];
		expect(eliminated?.bankrupt).toBe(true);
		expect(eliminated?.credits).toBe(0);
		expect(out.players[1]?.credits).toBe(STARTING_CREDITS + 50);
		// P0's Mercury/Venus transferred to the creditor; nothing released to unowned.
		expect(out.ownership[1]?.ownerId).toBe(1);
		expect(out.ownership[2]?.ownerId).toBe(1);
		expect(out.winnerId).toBe(1);
		expect(out.phase).toBe("awaiting-end");
		expect(out.log.join(" ")).toContain("MISSION COMPLETE");
	});

	it("freezes the match after victory: every action rejects", () => {
		const frozen = declareBankruptcy(unpayable());
		expect(() => rollDiceAndMove(frozen, diceRng([1, 1]))).toThrow(/Match complete/);
		expect(() => endTurn(frozen)).toThrow(/Match complete/);
		expect(() => buyProperty(frozen)).toThrow(/Match complete/);
		expect(() => payDebt(frozen)).toThrow(/Match complete/);
	});
});

describe("M2 turn order, rounds & pacing pins", () => {
	it("skips bankrupt commanders in turn order", () => {
		const state = {
			...scenarioState(3, [{}, { bankrupt: true }, {}]),
			phase: "awaiting-end" as const,
		};
		const next = endTurn(state);
		expect(next.currentPlayerIndex).toBe(2);
		expect(next.round).toBe(1);
	});

	it("increments the round when the scan wraps past an eliminated commander 0", () => {
		const state = {
			...scenarioState(3, [{ bankrupt: true }, {}, {}], {}, 1),
			phase: "awaiting-end" as const,
		};
		const first = endTurn(state);
		expect(first.currentPlayerIndex).toBe(2);
		expect(first.round).toBe(1);
		const second = endTurn({ ...first, phase: "awaiting-end" });
		expect(second.currentPlayerIndex).toBe(1);
		expect(second.round).toBe(2);
	});

	it("grants no extra roll on doubles", () => {
		const result = rollDiceAndMove(createGame(2), diceRng([3, 3]));
		expect(result.events.roll.doubles).toBe(true);
		const settled = passDecision(result.state);
		expect(settled.phase).toBe("awaiting-end");
		expect(settled.log.filter((line) => line.includes("rolled"))).toHaveLength(1);
	});
});
