import { describe, expect, it } from "vitest";
import { getSpace } from "./board";
import {
	build,
	buy,
	clonePlayers,
	computeRent,
	galaxyRentFor,
	holdsPair,
	mortgageValue,
	outpostCost,
	pass,
	pendingAction,
	playerAt,
	resolveLanding,
	sellBack,
	skipUpgrade,
	starbaseCost,
	upgradeOptions,
} from "./economy";
import { declareBankruptcy, mortgageProperty, sellStructure } from "./economy-liquidation";
import { createGame, FUEL_COST_CR, STARTING_CREDITS_CR } from "./game";
import type { GameState, Holding } from "./types";

/** Venus/Mercury pair: price 60 → base rent 10, tiers [10,20,30,40,60,80]. */
const VENUS = 2;
const MERCURY = 1;
const ANDROMEDA = 3;
const WHIRLPOOL = 10;

function claim(ownerId: number, over?: Partial<Holding>): Holding {
	return { ownerId, outposts: 0, starbase: false, mortgaged: false, ...over };
}

function withOwnership(state: GameState, ownership: Record<number, Holding>): GameState {
	return { ...state, ownership };
}

function withCredits(state: GameState, id: number, credits: number): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === id ? { ...p, credits } : { ...p })),
	};
}

function atPos(state: GameState, id: number, pos: number): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === id ? { ...p, pos } : { ...p })),
	};
}

function liquidating(state: GameState, debt: number, creditorId: number | null): GameState {
	return { ...state, phase: "awaitingLiquidation", debt, creditorId };
}

describe("build economics (two-way-door defaults)", () => {
	it("derives costs from tile price, rounded to 5 CR", () => {
		expect(outpostCost(60)).toBe(15);
		expect(starbaseCost(60)).toBe(30);
		expect(outpostCost(400)).toBe(100);
		expect(starbaseCost(400)).toBe(200);
		expect(sellBack(15)).toBe(8); // 50% of build cost
		expect(mortgageValue(60)).toBe(30);
		expect(mortgageValue(400)).toBe(200);
	});
});

describe("computeRent", () => {
	it("charges base rent for a single owned property", () => {
		const game = withOwnership(createGame(2), { [VENUS]: claim(0) });
		expect(computeRent(game, VENUS)).toBe(10);
	});

	it("doubles base rent for the full color pair (System Bonus)", () => {
		const game = withOwnership(createGame(2), {
			[MERCURY]: claim(0),
			[VENUS]: claim(0),
		});
		expect(computeRent(game, VENUS)).toBe(20);
		expect(holdsPair(game, VENUS)).toBe(true);
	});

	it("scales with outposts 1–3 and crowns at the Starbase tier", () => {
		const venusSpace = getSpace(VENUS);
		const tiers = venusSpace.kind === "property" ? venusSpace.rentTiers : [];
		for (const outposts of [1, 2, 3] as const) {
			const game = withOwnership(createGame(2), { [VENUS]: claim(0, { outposts }) });
			expect(computeRent(game, VENUS)).toBe(tiers[1 + outposts]);
		}
		const starbase = withOwnership(createGame(2), {
			[MERCURY]: claim(0),
			[VENUS]: claim(0, { outposts: 3, starbase: true }),
		});
		expect(computeRent(starbase, VENUS)).toBe(tiers[5]);
		expect(tiers[5]).toBe(80);
	});

	it("collects nothing while mortgaged", () => {
		const game = withOwnership(createGame(2), { [VENUS]: claim(0, { mortgaged: true }) });
		expect(computeRent(game, VENUS)).toBeNull();
	});

	it("scales galaxy rent by Galaxies owned (1→25 … 4→200)", () => {
		const base = createGame(2);
		expect(galaxyRentFor(base, 0)).toBe(0);
		expect(galaxyRentFor(withOwnership(base, { [ANDROMEDA]: claim(0) }), 0)).toBe(25);
		expect(
			galaxyRentFor(withOwnership(base, { [ANDROMEDA]: claim(0), [WHIRLPOOL]: claim(0) }), 0),
		).toBe(50);
		const galaxies = [ANDROMEDA, WHIRLPOOL, 17, 24]; // Sombrero, Triangulum
		for (let owned = 1; owned <= galaxies.length; owned += 1) {
			const ownership: Record<number, Holding> = {};
			for (const tile of galaxies.slice(0, owned)) ownership[tile] = claim(0);
			ownership[VENUS] = claim(0); // properties never count
			expect(galaxyRentFor(withOwnership(base, ownership), 0)).toBe([25, 50, 100, 200][owned - 1]);
		}
		// Mortgaged galaxies do not count toward the scaling.
		expect(
			galaxyRentFor(
				withOwnership(base, {
					[ANDROMEDA]: claim(0),
					[WHIRLPOOL]: claim(0, { mortgaged: true }),
				}),
				0,
			),
		).toBe(25);
	});
});

describe("upgradeOptions", () => {
	it("offers outposts on any owned planet without a pair", () => {
		const game = withOwnership(createGame(2), { [VENUS]: claim(0) });
		const opts = upgradeOptions(game, VENUS);
		expect(opts?.canOutpost).toBe(true);
		expect(opts?.canStarbase).toBe(false); // no pair
	});

	it("gates the Starbase behind the pair + 3 outposts", () => {
		const pair = withOwnership(createGame(2), {
			[MERCURY]: claim(0),
			[VENUS]: claim(0, { outposts: 3 }),
		});
		expect(upgradeOptions(pair, VENUS)?.canStarbase).toBe(true);
		const noPair = withOwnership(createGame(2), { [VENUS]: claim(0, { outposts: 3 }) });
		// Maxed out without the pair: nothing is buildable → no prompt at all.
		expect(upgradeOptions(noPair, VENUS)).toBeNull();
	});

	it("returns null when nothing is buildable (cap, mortgage, or funds)", () => {
		const capped = withOwnership(createGame(2), { [VENUS]: claim(0, { outposts: 3 }) });
		expect(upgradeOptions(capped, VENUS)).toBeNull();
		const mortgaged = withOwnership(createGame(2), {
			[MERCURY]: claim(0),
			[VENUS]: claim(0, { mortgaged: true }),
		});
		expect(upgradeOptions(mortgaged, VENUS)).toBeNull();
		const broke = withCredits(
			withOwnership(createGame(2), { [VENUS]: claim(0) }),
			0,
			outpostCost(60) - 1,
		);
		expect(upgradeOptions(broke, VENUS)).toBeNull();
	});
});

describe("resolveLanding", () => {
	it("opens Buy/Pass on an unclaimed sector", () => {
		const game = atPos(createGame(2), 0, VENUS);
		const { state } = resolveLanding(game);
		expect(state.phase).toBe("awaitingLandingAction");
		expect(pendingAction(state)).toEqual({ kind: "buy", tile: VENUS });
	});

	it("opens the Upgrade prompt on own buildable property", () => {
		const game = atPos(withOwnership(createGame(2), { [VENUS]: claim(0) }), 0, VENUS);
		const { state } = resolveLanding(game);
		expect(pendingAction(state)).toEqual({ kind: "upgrade", tile: VENUS });
	});

	it("stays quiet on own maxed or unaffordable property", () => {
		const capped = atPos(
			withOwnership(createGame(2), { [VENUS]: claim(0, { outposts: 3 }) }),
			0,
			VENUS,
		);
		expect(resolveLanding(capped).state.phase).toBe("rolling");
	});

	it("transfers rent to the rival owner and logs the dispatch", () => {
		const game = atPos(withOwnership(createGame(2), { [VENUS]: claim(1) }), 0, VENUS);
		const { state, events } = resolveLanding(game);
		expect(playerAt(state.players, 0).credits).toBe(STARTING_CREDITS_CR - 10);
		expect(playerAt(state.players, 1).credits).toBe(STARTING_CREDITS_CR + 10);
		expect(events).toContainEqual({ type: "rentPaid", amount: 10, from: 0, to: 1, tile: VENUS });
		expect(state.log.some((l) => l.includes("rent transferred to CASSINI-2"))).toBe(true);
		expect(state.phase).toBe("rolling");
	});

	it("collects no rent from a mortgaged sector", () => {
		const game = atPos(
			withOwnership(createGame(2), { [VENUS]: claim(1, { mortgaged: true }) }),
			0,
			VENUS,
		);
		const { state, events } = resolveLanding(game);
		expect(events).toHaveLength(0);
		expect(playerAt(state.players, 0).credits).toBe(STARTING_CREDITS_CR);
		expect(state.log.some((l) => l.includes("mortgaged"))).toBe(true);
	});

	it("opens liquidation when rent is unaffordable", () => {
		const game = atPos(
			withCredits(
				withOwnership(createGame(2), { [VENUS]: claim(1, { outposts: 3 }) }), // rent 60
				0,
				20,
			),
			0,
			VENUS,
		);
		const { state } = resolveLanding(game);
		expect(state.phase).toBe("awaitingLiquidation");
		expect(state.debt).toBe(60);
		expect(state.creditorId).toBe(1);
		expect(pendingAction(state).kind).toBe("liquidation");
	});

	it("ignores non-rentable spaces and rejects foreign phases", () => {
		const game = atPos(createGame(2), 0, 0); // Earth
		expect(resolveLanding(game).state.phase).toBe("rolling");
		const trapped = { ...createGame(2), phase: "awaitingBlackHoleChoice" as const };
		expect(() => resolveLanding(trapped)).toThrow();
	});
});

describe("buy / pass", () => {
	it("buys the sector: credits drop, ownership settles, phase closes", () => {
		const game = atPos(createGame(2), 0, VENUS);
		const { state, events } = buy(resolveLanding(game).state);
		expect(playerAt(state.players, 0).credits).toBe(STARTING_CREDITS_CR - 60);
		expect(state.ownership[VENUS]).toEqual(claim(0));
		expect(state.phase).toBe("rolling");
		expect(events).toContainEqual({ type: "purchased", tile: VENUS, price: 60 });
	});

	it("rejects unaffordable purchases and out-of-phase buys", () => {
		const poor = atPos(withCredits(createGame(2), 0, 59), 0, VENUS);
		expect(() => buy({ ...poor, phase: "awaitingLandingAction" })).toThrow();
		expect(() => buy(createGame(2))).toThrow();
	});

	it("pass opens the Orbital Auction when at least two seats are solvent", () => {
		const game = resolveLanding(atPos(createGame(2), 0, VENUS)).state;
		const { state, events } = pass(game);
		// M7: PASS on an unclaimed sector hands off to the auction engine.
		expect(state.phase).toBe("awaitingAuction");
		expect(state.auction?.tile).toBe(VENUS);
		expect(state.auction?.order).toEqual([0, 1]);
		expect(state.auction?.currentBid).toBe(0);
		expect(state.ownership[VENUS]).toBeUndefined();
		expect(playerAt(state.players, 0).credits).toBe(STARTING_CREDITS_CR);
		expect(events[0]).toEqual({ type: "auctionOpened", tile: VENUS });
	});

	it("pass leaves the sector unowned when fewer than two seats are solvent", () => {
		// Seat 1 cannot cover the 10 CR opening bid on Venus.
		const poor = withCredits(createGame(2), 1, 5);
		const landed = resolveLanding(atPos(poor, 0, VENUS)).state;
		const { state } = pass(landed);
		expect(state.phase).toBe("rolling");
		expect(state.auction).toBeNull();
		expect(state.ownership[VENUS]).toBeUndefined();
	});
});

describe("build", () => {
	it("raises up to 3 outposts across landings, then unlocks the Starbase", () => {
		let game = resolveLanding(
			atPos(withOwnership(createGame(2), { [MERCURY]: claim(0), [VENUS]: claim(0) }), 0, VENUS),
		).state;
		for (let i = 0; i < 3; i += 1) {
			const built = build(game, "outpost");
			game = built.state;
			expect(built.events[0]).toEqual({ type: "built", tile: VENUS, tier: "outpost" });
		}
		expect(game.ownership[VENUS]?.outposts).toBe(3);
		expect(playerAt(game.players, 0).credits).toBe(STARTING_CREDITS_CR - 3 * outpostCost(60));
		expect(() => build(game, "outpost")).toThrow(/cap/i);
		// Phase stays open in one landing; SKIP/DONE closes it in the view layer.
		expect(game.phase).toBe("awaitingLandingAction");
		const star = build(game, "starbase");
		expect(star.state.ownership[VENUS]?.starbase).toBe(true);
		expect(star.events[0]).toEqual({ type: "built", tile: VENUS, tier: "starbase" });
	});

	it("blocks the Starbase without the color pair", () => {
		const owned = withOwnership(createGame(2), { [VENUS]: claim(0, { outposts: 3 }) });
		const game = { ...atPos(owned, 0, VENUS), phase: "awaitingLandingAction" as const };
		expect(() => build(game, "starbase")).toThrow(/pair/i);
	});

	it("keeps the Upgrade prompt committable after the final build (REV-1)", () => {
		// 3rd outpost without the pair: nothing is buildable, but the landing
		// decision must stay open and committable — the view layer closes it
		// (DONE/Escape/self-close beat), never an unmount without a commit.
		const game = {
			...atPos(withOwnership(createGame(2), { [VENUS]: claim(0, { outposts: 2 }) }), 0, VENUS),
			phase: "awaitingLandingAction" as const,
		};
		const after = build(game, "outpost").state;
		expect(after.phase).toBe("awaitingLandingAction");
		expect(upgradeOptions(after, VENUS)).toBeNull();
		expect(pendingAction(after)).toEqual({ kind: "upgrade", tile: VENUS });
		expect(skipUpgrade(after).state.phase).toBe("rolling");
	});
});

describe("liquidation", () => {
	function debtGame(): GameState {
		return liquidating(
			atPos(
				withCredits(
					withOwnership(createGame(2), {
						[VENUS]: claim(0, { outposts: 1 }), // structured → not mortgageable
						[MERCURY]: claim(0),
						[ANDROMEDA]: claim(0),
					}),
					0,
					5,
				),
				0,
				VENUS,
			),
			60,
			1,
		);
	}

	it("mortgages structure-free sectors at 50% and settles when covered", () => {
		const game = debtGame();
		const { state, events } = mortgageProperty(game, ANDROMEDA); // +100 CR
		// 5 + 100 = 105 ≥ 60 debt → auto-settled: 60 CR to the creditor, 45 left.
		expect(playerAt(state.players, 0).credits).toBe(45);
		expect(state.ownership[ANDROMEDA]?.mortgaged).toBe(true);
		expect(state.phase).toBe("rolling");
		expect(state.debt).toBeNull();
		expect(playerAt(state.players, 1).credits).toBe(STARTING_CREDITS_CR + 60);
		expect(events.some((e) => e.type === "debtSettled")).toBe(true);
		expect(events.some((e) => e.type === "mortgaged")).toBe(true);
	});

	it("refuses to mortgage mortgaged or structured sectors", () => {
		const game = debtGame();
		expect(() => mortgageProperty(game, VENUS)).toThrow(); // structured
		const mortgaged = {
			...game,
			ownership: { ...game.ownership, [ANDROMEDA]: claim(0, { mortgaged: true }) },
		};
		expect(() => mortgageProperty(mortgaged, ANDROMEDA)).toThrow(/already/i);
	});

	it("sells structures back at 50% of build cost", () => {
		const game = liquidating(
			withCredits(
				withOwnership(createGame(2), {
					[VENUS]: claim(0, { outposts: 2 }),
				}),
				0,
				5,
			),
			60,
			1,
		);
		const { state, events } = sellStructure(game, VENUS, "outpost");
		expect(playerAt(state.players, 0).credits).toBe(13); // 5 + 8, debt still open
		expect(state.phase).toBe("awaitingLiquidation");
		expect(state.ownership[VENUS]?.outposts).toBe(1);
		expect(events).toContainEqual({
			type: "structureSold",
			tile: VENUS,
			tier: "outpost",
			amount: 8,
		});
		expect(() => sellStructure(game, VENUS, "starbase")).toThrow();
	});

	it("rejects liquidation actions outside the phase", () => {
		const game = createGame(2);
		expect(() => mortgageProperty(game, VENUS)).toThrow();
		expect(() => sellStructure(game, VENUS, "outpost")).toThrow();
		expect(() => declareBankruptcy(game)).toThrow();
	});
});

describe("bankruptcy & victory", () => {
	it("transfers credits, releases holdings, and skips the turn", () => {
		let game = liquidating(
			withOwnership(createGame(3), {
				[VENUS]: claim(0, { outposts: 1 }),
				[ANDROMEDA]: claim(0),
				[WHIRLPOOL]: claim(1),
			}),
			60,
			1,
		);
		game = withCredits(game, 0, 5);
		const { state, events } = declareBankruptcy(game);
		expect(playerAt(state.players, 0).bankrupt).toBe(true);
		expect(playerAt(state.players, 0).credits).toBe(0);
		expect(playerAt(state.players, 1).credits).toBe(STARTING_CREDITS_CR + 5);
		// All of player 0's holdings release to unowned; rival claims survive.
		expect(state.ownership[VENUS]).toBeUndefined();
		expect(state.ownership[ANDROMEDA]).toBeUndefined();
		expect(state.ownership[WHIRLPOOL]).toEqual(claim(1));
		expect(state.phase).toBe("rolling");
		expect(state.currentPlayerIndex).toBe(1); // eliminated seat skipped → next active
		expect(events).toContainEqual({ type: "bankrupt", id: 0, creditorId: 1 });
	});

	it("burns fee-debt credits when there is no creditor", () => {
		const game = liquidating(withCredits(createGame(2), 0, 10), FUEL_COST_CR, null);
		const { state } = declareBankruptcy(game);
		expect(playerAt(state.players, 0).bankrupt).toBe(true);
		expect(playerAt(state.players, 1).credits).toBe(STARTING_CREDITS_CR);
	});

	it("ends the match in Victory when one commander remains", () => {
		const game = liquidating(withCredits(createGame(2), 0, 0), 60, 1);
		const { state, events } = declareBankruptcy(game);
		expect(state.phase).toBe("gameOver");
		expect(state.winnerId).toBe(1);
		expect(events).toContainEqual({ type: "victory", id: 1 });
	});

	it("refuses bankruptcy while the debt is payable", () => {
		const game = liquidating(withCredits(createGame(2), 0, 100), 60, 1);
		expect(() => declareBankruptcy(game)).toThrow(/settle/i);
	});
});

describe("engine purity", () => {
	it("economy transitions never mutate the input state", () => {
		const game = withOwnership(createGame(2), { [VENUS]: claim(1) });
		const snapshot = JSON.stringify(game);
		resolveLanding(atPos(game, 0, VENUS));
		// Buy path: MERCURY is unclaimed in this snapshot.
		buy(resolveLanding(atPos(game, 0, MERCURY)).state);
		const liq = liquidating(game, 60, 1);
		mortgageProperty({ ...liq, ownership: { ...liq.ownership, [ANDROMEDA]: claim(0) } }, ANDROMEDA);
		expect(JSON.stringify(game)).toBe(snapshot);
	});

	it("clonePlayers deep-copies player records", () => {
		const game = createGame(2);
		const copies = clonePlayers(game.players);
		const first = copies[0];
		if (first) first.credits = 1;
		expect(game.players[0]?.credits).toBe(STARTING_CREDITS_CR);
	});
});
