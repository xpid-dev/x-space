/**
 * Milestone 2 economy tests: purchasing, rent (System Bonus, Outpost/Starbase
 * ladders, Galaxy scaling), on-landing upgrades, liquidation, bankruptcy,
 * turn-order skipping, and Victory detection. Every roll injects exact dice,
 * so the suite is fully deterministic.
 */
import { describe, expect, it } from "vitest";
import { GALAXY_RENT_BY_COUNT, OUTPOST_COST, STARBASE_COST } from "./board";
import {
	canBuildOn,
	computeRent,
	galaxiesOwned,
	mortgageValue,
	ownsFullPair,
	sellRefund,
	unmortgageCost,
} from "./economy";
import {
	buildOutpost,
	buildStarbase,
	createGame,
	debugPlacePlayer,
	debugSetBuildings,
	debugSetCredits,
	debugSetMortgaged,
	debugSetOwner,
	declareBankruptcy,
	endTurn,
	mortgageProperty,
	resolveBuy,
	resolveUpgrade,
	rollDiceAndMove,
	sellBuilding,
	settleDebt,
	unmortgageProperty,
} from "./game";
import type { GameState } from "./types";

const MERCURY = 1;
const VENUS = 2;
const ANDROMEDA = 3;
const CERES = 8;
const VESTA = 9;
const WHIRLPOOL = 10;
const JUPITER = 12;
const EUROPA = 13;
const SOMBRERO = 17;
const TRIANGULUM = 24;

const roll = (state: GameState, a: number, b: number): GameState =>
	rollDiceAndMove(state, { dice: [a, b] });

/** Nova (P0) rolls from 11 onto Europa (13). */
const novaOntoEuropa = (state: GameState): GameState => roll(debugPlacePlayer(state, 0, 11), 1, 1);

/** A 2-player match where Vega (P1) owns the Jovian pair with 2 Outposts on Europa. */
const vegaOwnsJovian = (): GameState => {
	let s = createGame(2, { seed: 1 });
	s = debugSetOwner(s, JUPITER, 1);
	s = debugSetOwner(s, EUROPA, 1);
	return debugSetBuildings(s, EUROPA, 2);
};

/**
 * Nova owes Vega 280 CR with 10 CR in hand. She also owns Ceres (2 Outposts)
 * and Vesta (bare) — the raw material for the liquidation fixtures.
 */
const inDeepDebt = (): GameState => {
	let s = debugSetCredits(vegaOwnsJovian(), 0, 10);
	s = novaOntoEuropa(s); // triggers the liquidation prompt
	expect(s.pending?.kind).toBe("liquidate");
	s = debugSetOwner(s, CERES, 0);
	s = debugSetBuildings(s, CERES, 2);
	return debugSetOwner(s, VESTA, 0);
};

describe("computeRent — planets & moons", () => {
	it("charges base rent on a single unimproved holding", () => {
		const s = debugSetOwner(createGame(2, { seed: 1 }), EUROPA, 1);
		expect(computeRent(s, EUROPA)).toMatchObject({
			amount: 20,
			base: 20,
			pairBonus: false,
			level: 0,
			mortgaged: false,
			creditor: 1,
		});
	});

	it("doubles rent when the owner holds the full color pair (System Bonus)", () => {
		let s = debugSetOwner(createGame(2, { seed: 1 }), EUROPA, 1);
		expect(computeRent(s, EUROPA).amount).toBe(20);
		s = debugSetOwner(s, JUPITER, 1);
		expect(computeRent(s, EUROPA)).toMatchObject({ amount: 40, base: 20, pairBonus: true });
		expect(computeRent(s, JUPITER)).toMatchObject({ amount: 36, base: 18, pairBonus: true });
	});

	it("does not double when only one half of the pair is owned", () => {
		const s = debugSetOwner(createGame(2, { seed: 1 }), EUROPA, 1);
		expect(computeRent(s, EUROPA).pairBonus).toBe(false);
	});

	it("scales rent by the Outpost ladder (1–3) and the Starbase tier", () => {
		let s = debugSetOwner(createGame(2, { seed: 1 }), EUROPA, 1);
		const tiers = [100, 280, 750, 925]; // rentTiers[1..4]
		for (const [i, rent] of tiers.entries()) {
			s = debugSetBuildings(s, EUROPA, i + 1);
			expect(computeRent(s, EUROPA).amount, `level ${i + 1}`).toBe(rent);
		}
		s = debugSetBuildings(s, EUROPA, 4);
		expect(computeRent(s, EUROPA)).toMatchObject({ amount: 925, level: 4 });
	});

	it("stacks the System Bonus on top of the building ladder", () => {
		let s = createGame(2, { seed: 1 });
		s = debugSetOwner(s, JUPITER, 1);
		s = debugSetOwner(s, EUROPA, 1);
		s = debugSetBuildings(s, EUROPA, 3);
		expect(computeRent(s, EUROPA).amount).toBe(1500); // 750 × 2
		s = debugSetBuildings(s, EUROPA, 4);
		expect(computeRent(s, EUROPA).amount).toBe(1850); // 925 × 2
	});

	it("collects nothing from mortgaged or unowned spaces", () => {
		let s = debugSetOwner(createGame(2, { seed: 1 }), EUROPA, 1);
		s = debugSetMortgaged(s, EUROPA, true);
		expect(computeRent(s, EUROPA)).toMatchObject({ amount: 0, mortgaged: true });
		expect(computeRent(createGame(2, { seed: 1 }), EUROPA).amount).toBe(0);
	});

	it("is inert on corners and card spaces", () => {
		const s = createGame(2, { seed: 1 });
		for (const index of [0, 4, 14, 21]) {
			expect(computeRent(s, index).amount, `space ${index}`).toBe(0);
		}
	});
});

describe("computeRent — Galaxies scale with holdings", () => {
	it("pays 25/50/100/200 as the owner accumulates Galaxies", () => {
		let s = createGame(2, { seed: 1 });
		s = debugSetOwner(s, ANDROMEDA, 1);
		expect(computeRent(s, ANDROMEDA).amount).toBe(GALAXY_RENT_BY_COUNT[1]);
		expect(computeRent(s, ANDROMEDA).amount).toBe(25);

		s = debugSetOwner(s, WHIRLPOOL, 1);
		expect(computeRent(s, ANDROMEDA).amount).toBe(50);
		expect(computeRent(s, WHIRLPOOL).amount).toBe(50);

		s = debugSetOwner(s, SOMBRERO, 1);
		expect(computeRent(s, SOMBRERO).amount).toBe(100);

		s = debugSetOwner(s, TRIANGULUM, 1);
		expect(computeRent(s, ANDROMEDA).amount).toBe(200);
		expect(galaxiesOwned(s, 1)).toBe(4);
	});

	it("charges nothing on a mortgaged Galaxy and counts only owned ones", () => {
		let s = createGame(2, { seed: 1 });
		s = debugSetOwner(s, ANDROMEDA, 1);
		s = debugSetOwner(s, WHIRLPOOL, 0); // rival holds one — does not count for Vega
		s = debugSetMortgaged(s, ANDROMEDA, true);
		expect(computeRent(s, ANDROMEDA).amount).toBe(0);
		expect(galaxiesOwned(s, 1)).toBe(1);
	});
});

describe("purchasing & ownership", () => {
	it("landing on unowned territory opens a Buy prompt; buying claims it", () => {
		const landed = roll(createGame(2, { seed: 1 }), 1, 1); // 0 → 2 Venus
		expect(landed.pending).toEqual({ kind: "buy", space: VENUS, price: 100 });
		expect(landed.lastMove?.landing).toEqual({ kind: "buy", space: VENUS });

		const bought = resolveBuy(landed, "buy");
		expect(bought.players[0]!.credits).toBe(1500 - 100);
		expect(bought.ownership.owner[VENUS]).toBe(0);
		expect(bought.pending).toBeNull();
		expect(bought.phase).toBe("end-turn");
		expect(bought.log.at(-1)!.message).toContain("claims Venus for 100 CR");
	});

	it("Galaxies trade at the flat Warp Gate price", () => {
		const landed = roll(debugPlacePlayer(createGame(2, { seed: 1 }), 0, 1), 1, 1); // → 3 Andromeda
		expect(landed.pending).toEqual({ kind: "buy", space: ANDROMEDA, price: 200 });
		const bought = resolveBuy(landed, "buy");
		expect(bought.players[0]!.credits).toBe(1300);
		expect(bought.ownership.owner[ANDROMEDA]).toBe(0);
	});

	it("passing leaves the space unowned and closes the prompt", () => {
		const landed = roll(createGame(2, { seed: 1 }), 1, 1);
		const passed = resolveBuy(landed, "pass");
		expect(passed.ownership.owner[VENUS]).toBeNull();
		expect(passed.players[0]!.credits).toBe(1500);
		expect(passed.pending).toBeNull();
		expect(passed.log.at(-1)!.message).toContain("passes on Venus");
	});

	it("refuses a purchase the player cannot afford, or outside a Buy prompt", () => {
		const landed = debugSetCredits(roll(createGame(2, { seed: 1 }), 1, 1), 0, 10);
		expect(() => resolveBuy(landed, "buy")).toThrowError(/Insufficient credits/);
		expect(() => resolveBuy(createGame(2, { seed: 1 }), "buy")).toThrowError(
			/Cannot resolve a purchase during phase "roll"/,
		);
		// Settled but decision-free (trapped on the Black Hole): no Buy to resolve.
		const trapped = roll(debugPlacePlayer(createGame(2, { seed: 1 }), 0, 12), 1, 1);
		expect(() => resolveBuy(trapped, "buy")).toThrowError(/No purchase is pending/);
	});
});

describe("on-landing rent transfers", () => {
	it("transfers rent automatically and logs the payment", () => {
		const s = novaOntoEuropa(vegaOwnsJovian());
		// Jovian pair + 2 Outposts on Europa: 280 × 2 System Bonus = 560.
		expect(s.players[0]!.credits).toBe(1500 - 560);
		expect(s.players[1]!.credits).toBe(1500 + 560);
		expect(s.lastMove?.landing).toMatchObject({
			kind: "rent",
			space: EUROPA,
			amount: 560,
			creditor: 1,
		});
		expect(s.lastMove?.creditsDelta).toBe(-560);
		expect(s.log.some((e) => e.kind === "rent" && e.message.includes("paid 560 CR to Vega"))).toBe(
			true,
		);
		expect(s.pending).toBeNull();
	});

	it("announces the System Bonus doubling in the log", () => {
		let s = createGame(2, { seed: 1 });
		s = debugSetOwner(s, JUPITER, 1);
		s = debugSetOwner(s, EUROPA, 1);
		s = novaOntoEuropa(s);
		expect(s.players[0]!.credits).toBe(1500 - 40);
		expect(s.log.some((e) => e.message.includes("System Bonus 2×"))).toBe(true);
	});

	it("collects nothing from a mortgaged rival holding", () => {
		let s = vegaOwnsJovian();
		s = debugSetMortgaged(s, EUROPA, true);
		s = novaOntoEuropa(s);
		expect(s.players[0]!.credits).toBe(1500);
		expect(s.players[1]!.credits).toBe(1500);
		expect(s.lastMove?.landing.kind).toBe("none");
		expect(
			s.log.some((e) => e.message.includes("mortgaged") && e.message.includes("no toll")),
		).toBe(true);
	});

	it("nets the Earth grant against rent in creditsDelta", () => {
		let s = createGame(2, { seed: 1 });
		s = debugSetOwner(s, VENUS, 1); // rent 8 on the wrap-around landing
		s = roll(debugPlacePlayer(s, 0, 26), 2, 2); // 26 → 2, passing Earth (+200)
		expect(s.players[0]!.credits).toBe(1500 + 200 - 8);
		expect(s.lastMove?.creditsDelta).toBe(192);
	});

	it("opens liquidation when the rent cannot be covered", () => {
		const s = novaOntoEuropa(debugSetCredits(vegaOwnsJovian(), 0, 10));
		expect(s.pending).toEqual({ kind: "liquidate", debt: 560, creditor: 1, reason: "rent" });
		expect(s.players[0]!.credits).toBe(10); // untouched until settled
		expect(s.log.some((e) => e.kind === "debt" && e.message.includes("liquidation required"))).toBe(
			true,
		);
	});
});

describe("on-landing upgrades", () => {
	/** Nova lands on her own Venus (reachable from Earth with 1+1) — Upgrade prompt. */
	const novaOnOwnVenus = (): GameState => {
		const s = debugSetOwner(createGame(2, { seed: 1 }), VENUS, 0);
		const landed = roll(debugPlacePlayer(s, 0, 0), 1, 1);
		expect(landed.pending).toEqual({ kind: "upgrade", space: VENUS });
		return landed;
	};

	it("offers the Upgrade prompt only when building is possible", () => {
		// Starbase already standing → nothing to offer.
		const done = debugSetBuildings(debugSetOwner(createGame(2, { seed: 1 }), VENUS, 0), VENUS, 4);
		expect(roll(debugPlacePlayer(done, 0, 0), 1, 1).pending).toBeNull();

		// 3 Outposts without the pair → Starbase locked, Outposts capped.
		const capped = debugSetBuildings(debugSetOwner(createGame(2, { seed: 1 }), VENUS, 0), VENUS, 3);
		expect(roll(debugPlacePlayer(capped, 0, 0), 1, 1).pending).toBeNull();

		// Mortgaged holdings can't build either.
		const mortgaged = debugSetMortgaged(
			debugSetOwner(createGame(2, { seed: 1 }), VENUS, 0),
			VENUS,
			true,
		);
		expect(roll(debugPlacePlayer(mortgaged, 0, 0), 1, 1).pending).toBeNull();
	});

	it("builds up to 3 Outposts, each deducting the flat cost", () => {
		let s = novaOnOwnVenus();
		for (const [i, level] of [1, 2, 3].entries()) {
			s = buildOutpost(s);
			expect(s.ownership.buildings[VENUS], `after build ${i + 1}`).toBe(level);
			expect(s.players[0]!.credits).toBe(1500 - OUTPOST_COST * (i + 1));
			expect(s.pending?.kind).toBe("upgrade"); // the bay stays open
		}
		expect(() => buildOutpost(s)).toThrowError(/cannot build Outposts/);
		expect(s.log.filter((e) => e.kind === "build")).toHaveLength(3);
	});

	it("locks the Starbase until the full color pair stands on 3 Outposts", () => {
		let s = novaOnOwnVenus();
		s = buildOutpost(s);
		s = buildOutpost(s);
		s = buildOutpost(s);
		expect(() => buildStarbase(s)).toThrowError(/needs the full Inner Rock pair/);

		s = debugSetOwner(s, MERCURY, 0); // complete the pair mid-prompt
		s = buildStarbase(s);
		expect(s.ownership.buildings[VENUS]).toBe(4);
		expect(s.players[0]!.credits).toBe(1500 - OUTPOST_COST * 3 - STARBASE_COST);
		expect(s.log.some((e) => e.message.includes("constructs a Starbase"))).toBe(true);
	});

	it("refuses Starbases before 3 Outposts and builds outside a prompt", () => {
		// Trapped on the Black Hole: phase "end-turn", no pending decision.
		const trapped = roll(debugPlacePlayer(createGame(2, { seed: 1 }), 0, 12), 1, 1);
		expect(trapped.pending).toBeNull();
		expect(() => buildStarbase(trapped)).toThrowError(/no upgrade is pending/);

		const landed = novaOnOwnVenus(); // level 0, pair incomplete
		expect(() => buildStarbase(landed)).toThrowError(/requires 3 Outposts/);
	});

	it("resolveUpgrade stands the ship down", () => {
		const s = resolveUpgrade(novaOnOwnVenus());
		expect(s.pending).toBeNull();
		expect(s.ownership.buildings[VENUS]).toBe(0);
	});

	it("canBuildOn encodes the full rule set", () => {
		let s = createGame(2, { seed: 1 });
		s = debugSetOwner(s, MERCURY, 0);
		expect(canBuildOn(s, 0, MERCURY)).toBe(true);
		expect(canBuildOn(s, 1, MERCURY)).toBe(false); // rival's planet
		s = debugSetBuildings(s, MERCURY, 4);
		expect(canBuildOn(s, 0, MERCURY)).toBe(false); // Starbase standing
		s = debugSetBuildings(s, MERCURY, 3);
		expect(canBuildOn(s, 0, MERCURY)).toBe(false); // pair required for tier 4
		s = debugSetOwner(s, VENUS, 0);
		expect(canBuildOn(s, 0, MERCURY)).toBe(true); // pair complete → Starbase unlocked
		s = debugSetMortgaged(s, MERCURY, true);
		expect(canBuildOn(s, 0, MERCURY)).toBe(false);
		expect(canBuildOn(s, 0, ANDROMEDA)).toBe(false); // Galaxies host no buildings
	});

	it("ownsFullPair tracks group completeness", () => {
		let s = createGame(2, { seed: 1 });
		expect(ownsFullPair(s, 0, "inner-rock")).toBe(false);
		s = debugSetOwner(s, MERCURY, 0);
		s = debugSetOwner(s, VENUS, 0);
		expect(ownsFullPair(s, 0, "inner-rock")).toBe(true);
		expect(ownsFullPair(s, 1, "inner-rock")).toBe(false);
	});
});

describe("liquidation & mortgages", () => {
	it("selling Outposts refunds 50% each while the debt stays open", () => {
		const first = sellBuilding(inDeepDebt(), CERES, "outpost");
		expect(first.players[0]!.credits).toBe(60); // 10 + 50, still short of 560
		expect(first.ownership.buildings[CERES]).toBe(1);
		expect(first.pending?.kind).toBe("liquidate");

		const second = sellBuilding(first, CERES, "outpost");
		expect(second.players[0]!.credits).toBe(110);
		expect(second.ownership.buildings[CERES]).toBe(0);
		expect(second.pending?.kind).toBe("liquidate");
	});

	it("settles the moment credits cover the debt", () => {
		let s = debugSetCredits(inDeepDebt(), 0, 520); // still short of 560
		s = sellBuilding(s, CERES, "outpost"); // 520 + 50 = 570 ≥ 560 → settle
		expect(s.pending).toBeNull();
		expect(s.players[0]!.credits).toBe(570 - 560);
		expect(s.players[1]!.credits).toBe(1500 + 560);
		expect(s.log.some((e) => e.message.includes("settles 560 CR with Vega"))).toBe(true);
	});

	it("sells a Starbase back at 50%, dropping it to 3 Outposts", () => {
		let s = createGame(2, { seed: 1 });
		s = debugSetOwner(s, MERCURY, 0);
		s = debugSetOwner(s, VENUS, 0);
		s = debugSetBuildings(s, MERCURY, 4);
		s = debugSetOwner(s, EUROPA, 1); // rival rent trap: 20 CR
		s = debugSetCredits(s, 0, 10);
		s = novaOntoEuropa(s);
		expect(s.pending).toMatchObject({ kind: "liquidate", debt: 20 });

		s = sellBuilding(s, MERCURY, "starbase"); // +250 → 260 ≥ 20 → settle
		expect(s.ownership.buildings[MERCURY]).toBe(3);
		expect(s.players[0]!.credits).toBe(10 + 250 - 20);
		expect(s.pending).toBeNull();
		expect(s.log.some((e) => e.message.includes("sells the Starbase on Mercury for 250 CR"))).toBe(
			true,
		);
	});

	it("refuses to sell what the player lacks or does not own", () => {
		const s = inDeepDebt();
		expect(() => sellBuilding(s, VESTA, "outpost")).toThrowError(/no Outposts to sell/); // bare
		expect(() => sellBuilding(s, MERCURY, "outpost")).toThrowError(/does not own/); // unowned
		expect(() => sellBuilding(s, EUROPA, "outpost")).toThrowError(/does not own/); // rival's
	});

	it("mortgages unbuilt holdings for 50% of price", () => {
		let s = debugSetCredits(inDeepDebt(), 0, 100);
		s = mortgageProperty(s, VESTA); // Vesta (200) raises 100 → 200 < 560: no settle
		expect(s.players[0]!.credits).toBe(200);
		expect(s.ownership.mortgaged[VESTA]).toBe(true);
		expect(s.pending?.kind).toBe("liquidate");
	});

	it("blocks mortgaging built or already-mortgaged holdings", () => {
		let s = inDeepDebt();
		expect(() => mortgageProperty(s, CERES)).toThrowError(/Sell the buildings/); // 2 Outposts stand
		s = debugSetBuildings(s, CERES, 0);
		s = mortgageProperty(s, CERES); // Ceres (180) raises 90 → 100 < 560
		expect(s.ownership.mortgaged[CERES]).toBe(true);
		expect(() => mortgageProperty(s, CERES)).toThrowError(/already mortgaged/);
	});

	it("lifts a mortgage for principal plus 10% interest", () => {
		let s = inDeepDebt();
		s = mortgageProperty(s, VESTA); // +100 → 110 < 560, stays open
		s = debugSetCredits(s, 0, 500);
		s = unmortgageProperty(s, VESTA); // 100 + 10 = 110
		expect(s.ownership.mortgaged[VESTA]).toBe(false);
		expect(s.players[0]!.credits).toBe(390);
		expect(() => unmortgageProperty(s, VESTA)).toThrowError(/not mortgaged/);
	});

	it("settleDebt refuses while the debt is unaffordable", () => {
		const s = inDeepDebt(); // 10 CR vs 560 CR debt
		expect(() => settleDebt(s)).toThrowError(/cannot cover 560 CR/);
	});

	it("refund and mortgage math follow the 50% / +10% rules", () => {
		expect(sellRefund("outpost")).toBe(50);
		expect(sellRefund("starbase")).toBe(250);
		expect(mortgageValue(180)).toBe(90);
		expect(unmortgageCost(180)).toBe(99);
		expect(mortgageValue(200)).toBe(100);
		expect(unmortgageCost(200)).toBe(110);
	});
});

describe("bankruptcy, elimination & victory", () => {
	/** Nova: 5 CR vs a 280 CR debt; owns Ceres (2 Outposts) and a mortgaged Vesta. */
	const doomed = (): GameState => {
		let s = debugSetCredits(vegaOwnsJovian(), 0, 5);
		s = novaOntoEuropa(s);
		expect(s.pending?.kind).toBe("liquidate");
		s = debugSetOwner(s, CERES, 0);
		s = debugSetBuildings(s, CERES, 2);
		s = debugSetOwner(s, VESTA, 0);
		return debugSetMortgaged(s, VESTA, true);
	};

	it("transfers credits and holdings to the creditor, then declares Victory", () => {
		const s = declareBankruptcy(doomed());
		const nova = s.players[0]!;
		const vega = s.players[1]!;
		expect(nova.bankrupt).toBe(true);
		expect(nova.credits).toBe(0);
		expect(vega.credits).toBe(1500 + 5); // her 1500 + Nova's last 5
		// Holdings: buildings demolished, mortgage survives the hand-over.
		expect(s.ownership.owner[CERES]).toBe(1);
		expect(s.ownership.buildings[CERES]).toBe(0);
		expect(s.ownership.owner[VESTA]).toBe(1);
		expect(s.ownership.mortgaged[VESTA]).toBe(true);
		expect(s.pending).toBeNull();
		// Last ship flying → Victory.
		expect(s.phase).toBe("victory");
		expect(s.winner).toBe(1);
		expect(s.log.some((e) => e.kind === "victory" && e.message.includes("Vega"))).toBe(true);
	});

	it("the Bank reclaims everything when no creditor exists", () => {
		let s = createGame(2, { seed: 1 });
		s = debugSetOwner(s, CERES, 0);
		s = debugSetBuildings(s, CERES, 1);
		// Forge a bank debt directly through the pending channel.
		s = {
			...s,
			phase: "end-turn",
			pending: { kind: "liquidate", debt: 999999, creditor: null, reason: "rent" },
		};
		const after = declareBankruptcy(s);
		expect(after.players[0]!.bankrupt).toBe(true);
		expect(after.ownership.owner[CERES]).toBeNull();
		expect(after.ownership.buildings[CERES]).toBe(0);
		expect(after.ownership.mortgaged[CERES]).toBe(false);
	});

	it("locks all actions once Victory is on the board", () => {
		const s = declareBankruptcy(doomed());
		expect(() => rollDiceAndMove(s)).toThrowError(/Cannot roll the dice during phase "victory"/);
		expect(() => endTurn(s)).toThrowError(/Cannot end the turn during phase "victory"/);
		expect(() => declareBankruptcy(s)).toThrowError(
			/Cannot declare bankruptcy during phase "victory"/,
		);
	});

	it("detects Victory in a 3-player match when two ships are lost", () => {
		let s = createGame(3, { seed: 1 });
		s = { ...s, players: s.players.map((p, i) => (i === 1 ? { ...p, bankrupt: true } : p)) };
		s = debugSetOwner(s, EUROPA, 2); // Rigel holds the rent trap
		s = debugSetCredits(s, 0, 5);
		s = novaOntoEuropa(s);
		expect(s.pending).toMatchObject({ kind: "liquidate", debt: 20, creditor: 2 });
		const after = declareBankruptcy(s);
		expect(after.phase).toBe("victory");
		expect(after.winner).toBe(2); // Rigel is the last ship flying
		expect(after.log.some((e) => e.kind === "victory" && e.message.includes("Rigel"))).toBe(true);
	});
});

describe("turn order skips eliminated ships", () => {
	it("endTurn jumps over bankrupt players and keeps the round honest", () => {
		let s = createGame(3, { seed: 1 });
		s = {
			...s,
			phase: "end-turn",
			players: s.players.map((p, i) => (i === 1 ? { ...p, bankrupt: true } : p)),
		};
		s = endTurn(s); // 0 → 2 (Vega skipped)
		expect(s.currentPlayerIndex).toBe(2);
		expect(s.turn).toBe(1);
		s = { ...s, phase: "end-turn" };
		s = endTurn(s); // 2 → 0 wraps the round
		expect(s.currentPlayerIndex).toBe(0);
		expect(s.turn).toBe(2);
	});

	it("endTurn refuses while a decision is pending", () => {
		const landed = roll(createGame(2, { seed: 1 }), 1, 1); // Buy prompt open
		expect(() => endTurn(landed)).toThrowError(/decision is pending/);
	});

	it("an eliminated ship mid-match is never chosen again", () => {
		let s = createGame(2, { seed: 1 });
		s = {
			...s,
			phase: "end-turn",
			players: s.players.map((p, i) => (i === 0 ? { ...p, bankrupt: true } : p)),
		};
		s = endTurn(s); // 0 is eliminated → 1
		expect(s.currentPlayerIndex).toBe(1);
	});
});
