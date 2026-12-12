import { describe, expect, it } from "vitest";
import { BOARD } from "./board";
import {
	buildCost,
	buildOffers,
	holdingAt,
	holdingsOf,
	holdingView,
	liquidationDesk,
	liquidationValue,
	mortgage,
	payDebt,
	rentFor,
	sellBuildings,
} from "./economy";
import {
	answerDesk,
	buyProperty,
	cheapestLiquidation,
	createGame,
	declareBankruptcy,
	endTurn,
	rollDiceAndMove,
} from "./game";
import { scriptRng } from "./rng";
import type { BuildTier, GameState, Holding } from "./types";

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function deed(index: number, ownerId: string, builds: number, mortgaged = false): Holding {
	const tier: BuildTier =
		builds === 0 ? "bare" : builds === 4 ? "starbase" : (`outpost${builds}` as BuildTier);

	return { index, ownerId, builds, tier, mortgaged };
}

/** A parked crew: one ship per seat at `positions`, with `credits` in the hold. */
function parked(
	positions: readonly number[],
	credits: number | readonly number[] = 1200,
	deeds: readonly Holding[] = [],
): GameState {
	const game = createGame(positions.length as 2 | 3 | 4);
	const budget = (seat: number): number =>
		typeof credits === "number" ? credits : (credits[seat] ?? 0);

	return {
		...game,
		players: game.players.map((ship, seat) => ({
			...ship,
			position: positions[seat] ?? 0,
			credits: budget(seat),
		})),
		holdings: [...deeds].sort((left, right) => left.index - right.index),
	};
}

const credits = (state: GameState, playerId: string): number | undefined =>
	state.players.find((ship) => ship.id === playerId)?.credits;

const messages = (state: GameState): readonly string[] => state.log.map((entry) => entry.message);

/* -------------------------------------------------------------------------- */
/* Rent                                                                       */
/* -------------------------------------------------------------------------- */

describe("rent", () => {
	it("doubles the bare rent once a colour pair is in one name", () => {
		// The Moon and Orbital Gateway are one pair: 25 CR bare, 50 CR paired.
		expect(rentFor(parked([27, 2], 1200, [deed(27, "P2", 0)]), 27)).toBe(30); // 25, billed as 30
		expect(rentFor(parked([27, 2], 1200, [deed(27, "P2", 0), deed(26, "P2", 0)]), 27)).toBe(50);
	});

	it("scales rent with the Outposts and Starbase parked on a planet", () => {
		const ladder = (deeds: readonly Holding[]): number => rentFor(parked([12, 2], 1200, deeds), 12);

		const jovian = BOARD[12];
		expect(jovian.kind === "planet" && jovian.rentTiers).toEqual([10, 50, 150, 350, 800]);
		expect(ladder([deed(12, "P2", 0)])).toBe(10);
		expect(ladder([deed(12, "P2", 1)])).toBe(50);
		expect(ladder([deed(12, "P2", 2)])).toBe(150);
		expect(ladder([deed(12, "P2", 3)])).toBe(350);
		expect(ladder([deed(12, "P2", 4)])).toBe(800);
	});

	it("doubles rent for a complete pair even beside an empty Warp Gate", () => {
		const state = parked([27, 2], 1200, [deed(26, "P2", 0), deed(27, "P2", 0)]);

		expect(rentFor(state, 27)).toBe(50); // 25 CR × 2
	});

	it("scales Warp Gate rent by every gate its owner holds", () => {
		const held = (gates: readonly number[]): GameState =>
			parked(
				[10, 2],
				1200,
				gates.map((index) => deed(index, "P2", 0)),
			);

		expect(rentFor(held([10]), 10)).toBe(30); // one gate: 25 CR, billed as 30
		expect(rentFor(held([10, 3]), 10)).toBe(50);
		expect(rentFor(held([10, 3, 17]), 10)).toBe(100);
		expect(rentFor(held([10, 3, 17, 24]), 10)).toBe(200);
	});

	it("charges no rent on a mortgaged space, on open orbit, or to yourself", () => {
		expect(rentFor(parked([12, 2], 1200, [deed(12, "P2", 3, true)]), 12)).toBe(0);
		expect(rentFor(parked([12, 2]), 12)).toBe(0);
		expect(rentFor(parked([4, 2]), 4)).toBe(0);

		// Your own rock bills you nothing; it only tempts you to build on it.
		const own = rollDiceAndMove(parked([10, 2], 1200, [deed(12, "P1", 2)]), scriptRng([1, 1]));

		expect(own.players[0]?.position).toBe(12);
		expect(credits(own, "P1")).toBe(1200);
		expect(own.decision).toMatchObject({
			kind: "build",
			spaceIndex: 12,
			tier: "outpost",
			cost: 90,
		});
	});

	it("transfers rent the moment a ship lands on it", () => {
		const paid = rollDiceAndMove(
			parked([10, 2], 1200, [deed(12, "P2", 1), deed(13, "P2", 1)]),
			scriptRng([1, 1]),
		);

		expect(paid.players[0]?.position).toBe(12);
		expect(credits(paid, "P1")).toBe(1100); // the pair is worth 100 CR, doubled
		expect(credits(paid, "P2")).toBe(1300);
		expect(messages(paid).at(-1)).toBe("Paid 100 CR for rent on Jupiter to P2.");
		expect(endTurn(paid).currentPlayerIndex).toBe(1);
	});

	it("bills a warp toll and a planet rent on the same flight", () => {
		const fees = rollDiceAndMove(
			parked([8, 2], 1200, [deed(10, "P2", 0), deed(24, "P2", 0)]),
			scriptRng([1, 1]),
		);

		// 2 spaces: Ceres → Whirlpool (10), which P2 holds, warping P1 on to
		// Triangulum (24) — also P2's. A gate never skips its own toll, and the
		// space a ship finally stands on bills its landlord too.
		expect(fees.players[0]?.position).toBe(24);
		expect(fees.players[0]?.path?.warpFrom).toBe(10);
		console.log("fees", JSON.stringify(fees.players.map((p) => [p.id, p.position, p.credits])));
		console.log("fees log", JSON.stringify(fees.log));
		expect(credits(fees, "P1")).toBe(1100); // 1200 − 50 toll − 50 rent
		expect(credits(fees, "P2")).toBe(1300); // + the toll and the rent it is owed
		expect(messages(fees).at(-2)).toBe("Paid 50 CR for rent on Whirlpool to P2.");
		expect(messages(fees).at(-1)).toBe("Paid 50 CR for rent on Triangulum to P2.");
	});

	it("hands the die over with the rent still owed", () => {
		const squeezed = rollDiceAndMove(
			parked(
				[11, 2],
				[80, 1200],
				[deed(12, "P2", 1), deed(13, "P2", 1), deed(17, "P1", 0), deed(24, "P1", 0)],
			),
			scriptRng([1, 1]),
		);

		expect(squeezed.decision).toMatchObject({ kind: "liquidation", debt: 100, creditorId: "P2" });
		expect(cheapestLiquidation(squeezed)?.id).toBe("mortgage:17");

		const answered = answerDesk(squeezed);

		expect(credits(answered, "P1")).toBe(55); // 80 + 75 raised − 100 owed
		expect(credits(answered, "P2")).toBe(1300);
		expect(holdingAt(answered, 17)?.mortgaged).toBe(true);
		expect(answered.decision).toBeNull();
		expect(answered.result).toBeNull(); // the crew survived, it just paid

		expect(endTurn(squeezed).currentPlayerIndex).toBe(1); // ignoring it settles nothing
	});

	it("ends the match the moment only one crew is left standing", () => {
		const broke = parked([11, 2], [20, 5000], [deed(12, "P2", 2), deed(13, "P2", 2)]);
		const landed = rollDiceAndMove(broke, scriptRng([1, 1]));

		expect(landed.players[0]).toMatchObject({ bankrupt: true, credits: 0 });
		expect(credits(landed, "P2")).toBe(5020); // the last 20 CR went to the creditor
		expect(holdingsOf(landed, "P1")).toHaveLength(0); // and it owned nothing to release
		expect(landed.result).toEqual({
			kind: "victory",
			winnerId: "P2",
			reason: "last-crew-standing",
		});

		expect(endTurn(landed).currentPlayerIndex).toBe(0); // the match is already called
	});

	it("releases a bankrupt crew's deeds back into open orbit", () => {
		const wiped = payDebt(
			parked([12, 2, 8], [20, 20, 1200], [deed(6, "P1", 0), deed(22, "P1", 0)]),
			"P1",
			1000,
			"P3",
			"rent on Eris",
		);

		expect(wiped.players[0]).toMatchObject({ bankrupt: true, credits: 0 });
		expect(holdingsOf(wiped, "P1")).toHaveLength(0); // released, not handed over
		expect(credits(wiped, "P3")).toBe(1220); // and the last 20 CR went to the creditor
	});

	it("opens the liquidation desk while the crew can still raise the rent", () => {
		const squeezed = payDebt(
			parked([12, 2, 8], [20, 20, 1200], [deed(6, "P1", 0), deed(22, "P1", 0)]),
			"P1",
			100,
			"P3",
			"rent on Eris",
		);

		expect(squeezed.decision).toMatchObject({ kind: "liquidation", debt: 100, creditorId: "P3" });
		expect(cheapestLiquidation(squeezed)?.id).toBe("mortgage:6");

		const paid = answerDesk(squeezed);

		expect(paid.decision).toBeNull(); // the desk closes the moment it is answered
		expect(credits(paid, "P1")).toBe(50); // 20 + 40 + 90 raised − 100 owed
		expect(credits(paid, "P3")).toBe(1300); // …and the landlord was paid in full
	});

	it("skips a dead crew when the die moves on", () => {
		const state = parked(
			[12, 2, 8, 26],
			[1200, 20, 1200, 1200],
			[deed(10, "P1", 0), deed(24, "P1", 0)],
		);
		const dead = endTurn(rollDiceAndMove(state, scriptRng([2, 2])));

		// P1's four spaces end in the Event Horizon, so P2 never owes anything.
		expect(dead.currentPlayerIndex).toBe(1);
	});
});

/* -------------------------------------------------------------------------- */
/* Buying, building, selling                                                  */
/* -------------------------------------------------------------------------- */

describe("buying", () => {
	it("offers an unheld planet to the crew that lands on it", () => {
		const approached = rollDiceAndMove(parked([0, 2], 1200, []), scriptRng([6, 6]));

		expect(approached.decision).toMatchObject({
			kind: "purchase",
			playerId: "P1",
			spaceIndex: 12,
			price: 120,
		});

		const bought = buyProperty(approached);

		expect(bought.decision).toBeNull();
		expect(credits(bought, "P1")).toBe(1080);
		expect(holdingsOf(bought, "P1").map((holding) => holding.index)).toEqual([12]);
		expect(holdingView(bought, 12)).toEqual({ ownerId: "P1", systemOwned: false, marker: "" });
		expect(endTurn(bought).currentPlayerIndex).toBe(1); // answered, so the die moves on
	});

	it("drops an offer nobody answered once the turn ends", () => {
		const approached = rollDiceAndMove(parked([0, 2], 1200, []), scriptRng([6, 6]));
		const handed = endTurn(approached);

		expect(handed.decision).toBeNull();
		expect(handed.currentPlayerIndex).toBe(1);
		expect(credits(handed, "P1")).toBe(1200); // Jupiter stays in open orbit
		expect(handed.log.some((entry) => entry.pending === true)).toBe(false);
	});
});

describe("upgrading", () => {
	it("only offers builds on property the crew actually holds", () => {
		const own = parked([12, 2], 1200, [deed(12, "P1", 0)]);
		const rival = parked([12, 2], 1200, [deed(12, "P2", 0)]);
		const gate = parked([3, 2], 1200, [deed(3, "P1", 0)]);

		expect(buildOffers(own, BOARD[12], "P1").map((offer) => offer.label)).toEqual([
			"Build Outpost · Jupiter · 90 CR",
		]);
		expect(buildOffers(rival, BOARD[12], "P1")).toHaveLength(0);
		expect(buildOffers(gate, BOARD[3], "P1")).toHaveLength(0); // gates never take Outposts
	});

	it("refuses a Starbase until the whole colour pair is held", () => {
		const stranded = parked([12, 2], 1200, [deed(12, "P2", 3)]);

		expect(buildOffers(stranded, BOARD[12], "P2")).toHaveLength(0); // Europa is in open orbit

		const paired = parked([12, 2], 1200, [deed(12, "P2", 3), deed(13, "P2", 0)]);

		expect(buildOffers(paired, BOARD[12], "P2").map((offer) => [offer.tier, offer.cost])).toEqual([
			["starbase", 360],
		]);
	});

	it("prices an Outpost at a quarter of the top rent tier, and a Starbase at four", () => {
		expect(buildCost(BOARD[12], "outpost")).toBe(90);
		expect(buildCost(BOARD[12], "starbase")).toBe(360);

		for (const space of BOARD) {
			if (space.kind !== "planet") continue;
			expect(buildCost(space, "starbase"), `${space.name} Starbase`).toBe(
				buildCost(space, "outpost") * 4,
			);
		}
	});
});

describe("liquidation", () => {
	it("sells buildings back for half, and leaves the land mortgaged", () => {
		const sold = sellBuildings(parked([12, 2], 1200, [deed(12, "P2", 2)]), 12);

		expect(credits(sold, "P2")).toBe(1290); // 2 Outposts at 90 CR, refunded at 50%
		expect(holdingAt(sold, 12)).toEqual({
			index: 12,
			ownerId: "P2",
			builds: 0,
			tier: "bare",
			mortgaged: true,
		});
		expect(rentFor(sold, 12)).toBe(0);
	});

	it("mortgages a whole planet for half its list price", () => {
		const mortgaged = mortgage(parked([12, 2], 1200, [deed(12, "P2", 1)]), 12);

		expect(credits(mortgaged, "P2")).toBe(1260); // Jupiter lists at 120 CR
		expect(holdingAt(mortgaged, 12)?.mortgaged).toBe(true);
		expect(rentFor(mortgaged, 12)).toBe(0);
	});

	it("lists everything a broke crew could still raise, cheapest first", () => {
		const state = parked([12, 2], 10, [deed(12, "P2", 1), deed(13, "P2", 0)]);

		expect(liquidationDesk(state, "P2").map((option) => [option.id, option.refund])).toEqual([
			["sell:12", 45],
			["mortgage:12", 60],
			["mortgage:13", 60],
		]);
		expect(liquidationValue(state, "P2")).toBe(165);
	});

	it("pushes a crew with nothing left to sell onto the scrap heap", () => {
		const wiped = payDebt(parked([12, 2], [20, 1200], []), "P1", 100, "P2", "rent on Jupiter");

		expect(wiped.players[0]).toMatchObject({ bankrupt: true, credits: 0 });
		expect(credits(wiped, "P2")).toBe(1220); // the 20 CR that were left went to P2
	});

	it("lets a crew give up rather than scrape the rent together", () => {
		const squeezed = payDebt(
			parked([12, 2, 8], [20, 20, 1200], [deed(6, "P1", 0), deed(22, "P1", 0)]),
			"P1",
			100,
			"P3",
			"rent on Eris",
		);
		const given = declareBankruptcy(squeezed);

		expect(squeezed.decision).toMatchObject({ kind: "liquidation", debt: 100, creditorId: "P3" });

		expect(given.players[0]).toMatchObject({ bankrupt: true, credits: 0 });
		expect(holdingsOf(given, "P1")).toHaveLength(0); // released, not handed to P3
		expect(credits(given, "P3")).toBe(1220); // giving up is cheaper than paying
	});
});
