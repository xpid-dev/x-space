import { describe, expect, it } from "vitest";
import { getSpace } from "./board";
import {
	countOwnedGalaxies,
	getGalaxyRent,
	getLiquidationCapacity,
	getMortgageValue,
	getNetWorth,
	getOwnedSpaceIndices,
	getPropertyRent,
	getPropertyRentAtTier,
	getUpgradeAvailability,
	getUpgradeSellValue,
	MAX_OUTPOSTS,
	ownsFullGroup,
	STARBASE_TIER,
	SYSTEM_BONUS_MULTIPLIER,
} from "./economy";
import {
	buildUpgrade,
	buyProperty,
	createGame,
	type DiceRandom,
	declareBankruptcy,
	declinePurchase,
	endTurn,
	finishUpgrade,
	getActivePlayer,
	mortgageProperty,
	rollDiceAndMove,
	sellUpgrade,
} from "./game";
import type { DiceRoll, GameState, Player, PropertyOwnership } from "./types";

function makeRandom(rolls: readonly DiceRoll[]): DiceRandom {
	const values = rolls.flatMap(([first, second]) => [(first - 0.5) / 6, (second - 0.5) / 6]);
	let index = 0;
	return () => values[index++] ?? 0;
}

function roll(state: GameState, first: number, second: number): GameState {
	return rollDiceAndMove(state, makeRandom([[first, second]]));
}

function withPlayers(state: GameState, update: (player: Player) => Player): GameState {
	return { ...state, players: state.players.map((player) => update({ ...player })) };
}

function withActive(
	state: GameState,
	patch: Partial<Pick<Player, "position" | "credits" | "bankrupt">>,
): GameState {
	return {
		...state,
		players: state.players.map((player, index) =>
			index === state.currentPlayerIndex ? { ...player, ...patch } : { ...player },
		),
	};
}

function withOwnership(state: GameState, ownership: Record<number, PropertyOwnership>): GameState {
	return { ...state, ownership };
}

function withCurrent(state: GameState, currentPlayerIndex: number): GameState {
	return { ...state, currentPlayerIndex };
}

function own(ownerId: number, upgrades = 0, mortgaged = false): PropertyOwnership {
	return { ownerId, upgrades, mortgaged };
}

/** Move the active player to `target` using a deterministic non-double roll. */
function landActive(state: GameState, target: number, first = 1, second = 1): GameState {
	const steps = first + second;
	const start = (target - steps + 28) % 28;
	return roll(withActive(state, { position: start }), first, second);
}

function property(index: number) {
	const space = getSpace(index);
	if (space.kind !== "property") throw new Error(`Space ${index} is not a property.`);
	return space;
}

function galaxy(index: number) {
	const space = getSpace(index);
	if (space.kind !== "galaxy") throw new Error(`Space ${index} is not a galaxy.`);
	return space;
}

const MERCURY = 1;
const VENUS = 2;
const ANDROMEDA = 3;
const MARS = 5;
const CERES = 8;
const WHIRLPOOL = 10;
const SOMBRERO = 17;
const TRIANGULUM = 24;

describe("rent calculation", () => {
	it("uses the base tier when unupgraded and no color pair is held", () => {
		const state = withOwnership(createGame(2), { [VENUS]: own(0) });
		expect(getPropertyRent(state, property(VENUS))).toBe(20);
		expect(getPropertyRentAtTier(state, property(VENUS), 0)).toBe(20);
	});

	it("doubles every tier with the System Bonus for owning the full pair", () => {
		const state = withOwnership(createGame(2), {
			[VENUS]: own(0, 2),
			[MERCURY]: own(0),
		});
		expect(ownsFullGroup(state, 0, "inner-rock")).toBe(true);
		expect(getPropertyRent(state, property(VENUS))).toBe(
			property(VENUS).rentTiers[2] * SYSTEM_BONUS_MULTIPLIER,
		);
		expect(getPropertyRent(state, property(VENUS))).toBe(200);
	});

	it("scales Starbase rent and never looks past tier 4", () => {
		const state = withOwnership(createGame(2), {
			[VENUS]: own(0, STARBASE_TIER),
			[MERCURY]: own(0),
		});
		expect(getPropertyRent(state, property(VENUS))).toBe(280 * 2);
		expect(getPropertyRentAtTier(state, property(VENUS), 9)).toBe(280 * 2);
	});

	it("collects no rent from mortgaged properties or galaxies", () => {
		const state = withOwnership(createGame(2), {
			[VENUS]: own(0, 2, true),
			[ANDROMEDA]: own(0, 0, true),
		});
		expect(getPropertyRent(state, property(VENUS))).toBe(0);
		expect(getGalaxyRent(state, galaxy(ANDROMEDA))).toBe(0);
	});

	it.each([
		[1, 25],
		[2, 50],
		[3, 100],
		[4, 200],
	])("scales galaxy rent with %i owned galaxies to %i CR", (owned, expected) => {
		const galaxies = [ANDROMEDA, WHIRLPOOL, SOMBRERO, TRIANGULUM].slice(0, owned);
		const ownership = Object.fromEntries(galaxies.map((index) => [index, own(0)]));
		const state = withOwnership(createGame(2), ownership);

		expect(countOwnedGalaxies(state, 0)).toBe(owned);
		expect(getGalaxyRent(state, galaxy(ANDROMEDA))).toBe(expected);
	});

	it("reports mortgage, sell-back, capacity, and net-worth values", () => {
		const state = withOwnership(createGame(2), {
			[VENUS]: own(0, 2),
			[CERES]: own(0),
			[ANDROMEDA]: own(0),
		});

		expect(getMortgageValue(property(VENUS))).toBe(40);
		expect(getUpgradeSellValue(property(VENUS))).toBe(25);
		expect(getOwnedSpaceIndices(state, 0)).toEqual([VENUS, ANDROMEDA, CERES]);
		expect(getLiquidationCapacity(state, 0)).toBe(25 * 2 + 40 + 70 + 100);
		expect(getNetWorth(state, 0)).toBe(1500 + 80 + 50 * 2 + 140 + 200);
	});
});

describe("property purchasing", () => {
	it("prompts for an unowned property landing and completes the purchase", () => {
		const landed = landActive(createGame(2), VENUS);
		expect(landed.phase).toBe("awaiting-purchase");
		expect(landed.ownership[VENUS]).toBeUndefined();

		const bought = buyProperty(landed);
		expect(bought.phase).toBe("awaiting-end");
		expect(bought.ownership[VENUS]).toEqual({ ownerId: 0, upgrades: 0, mortgaged: false });
		expect(getActivePlayer(bought).credits).toBe(1500 - 80);
		expect(bought.log.some((entry) => entry.kind === "purchase")).toBe(true);
		expect(bought.log.at(-1)?.message).toContain("claimed Venus for 80 CR");
	});

	it("prompts for an unowned galaxy and buys it for 200 CR", () => {
		const landed = landActive(createGame(2), ANDROMEDA);
		expect(landed.phase).toBe("awaiting-purchase");
		const bought = buyProperty(landed);
		expect(bought.ownership[ANDROMEDA]).toEqual({
			ownerId: 0,
			upgrades: 0,
			mortgaged: false,
		});
		expect(getActivePlayer(bought).credits).toBe(1300);
	});

	it("allows passing without taking ownership", () => {
		const landed = landActive(createGame(2), VENUS);
		const passed = declinePurchase(landed);
		expect(passed.phase).toBe("awaiting-end");
		expect(passed.ownership[VENUS]).toBeUndefined();
		expect(getActivePlayer(passed).credits).toBe(1500);
		expect(passed.log.at(-1)?.message).toContain("passed on claiming Venus");
	});

	it("auto-passes when the active player cannot afford the listing", () => {
		const broke = withActive(createGame(2), { credits: 10 });
		const landed = landActive(broke, VENUS);
		expect(landed.phase).toBe("awaiting-end");
		expect(landed.ownership[VENUS]).toBeUndefined();
		expect(landed.log.at(-1)?.message).toContain("cannot afford Venus");
	});

	it("ignores purchase attempts outside the purchase phase or after ownership", () => {
		const landed = landActive(createGame(2), VENUS);
		const bought = buyProperty(landed);
		expect(buyProperty(bought)).toBe(bought);
		expect(buyProperty(createGame(2))).toEqual(createGame(2));
	});

	it("blocks ending the turn while a purchase prompt is open", () => {
		const landed = landActive(createGame(2), VENUS);
		expect(endTurn(landed)).toBe(landed);
	});
});

describe("automatic rent transfers", () => {
	it("charges base rent on an unimproved owned property", () => {
		const base = withCurrent(withOwnership(createGame(2), { [VENUS]: own(0) }), 1);
		const landed = landActive(base, VENUS);
		expect(landed.phase).toBe("awaiting-end");
		expect(getActivePlayer(landed).credits).toBe(1480);
		expect(landed.players[0]?.credits).toBe(1520);
		expect(landed.log.at(-1)?.message).toContain("paid 20 CR rent");
	});

	it("charges the doubled System Bonus rent with upgrades", () => {
		const base = withCurrent(
			withOwnership(createGame(2), {
				[VENUS]: own(0, 2),
				[MERCURY]: own(0),
			}),
			1,
		);
		const landed = landActive(base, VENUS);
		expect(getActivePlayer(landed).credits).toBe(1300);
		expect(landed.players[0]?.credits).toBe(1700);
	});

	it("charges scaled galaxy rent based on the owner's total holdings", () => {
		const base = withCurrent(
			withOwnership(createGame(2), {
				[ANDROMEDA]: own(0),
				[WHIRLPOOL]: own(0),
				[SOMBRERO]: own(0),
			}),
			1,
		);
		const landed = landActive(base, ANDROMEDA);
		expect(getActivePlayer(landed).credits).toBe(1400);
		expect(landed.players[0]?.credits).toBe(1600);
	});

	it("does not charge rent on your own property", () => {
		const base = withOwnership(createGame(2), { [MARS]: own(0) });
		const landed = landActive(base, MARS);
		expect(landed.phase).toBe("awaiting-upgrade");
		expect(getActivePlayer(landed).credits).toBe(1500);
	});

	it("skips rent collection for mortgaged sectors", () => {
		const base = withCurrent(withOwnership(createGame(2), { [VENUS]: own(0, 0, true) }), 1);
		const landed = landActive(base, VENUS);
		expect(landed.phase).toBe("awaiting-end");
		expect(getActivePlayer(landed).credits).toBe(1500);
		expect(landed.players[0]?.credits).toBe(1500);
		expect(landed.log.at(-1)?.message).toContain("mortgaged");
	});
});

describe("on-landing upgrades", () => {
	it("lets the owner build up to three Outposts without a color pair", () => {
		const landed = landActive(withOwnership(createGame(2), { [VENUS]: own(0) }), VENUS);
		expect(landed.phase).toBe("awaiting-upgrade");

		const one = buildUpgrade(landed);
		expect(one.ownership[VENUS]?.upgrades).toBe(1);
		expect(one.phase).toBe("awaiting-upgrade");
		expect(getActivePlayer(one).credits).toBe(1500 - 50);

		const two = buildUpgrade(one);
		const three = buildUpgrade(two);
		expect(three.ownership[VENUS]?.upgrades).toBe(MAX_OUTPOSTS);
		expect(three.phase).toBe("awaiting-end");
		expect(buildUpgrade(three)).toBe(three);
	});

	it("keeps the Starbase locked until the color pair is owned", () => {
		const single = withOwnership(createGame(2), { [VENUS]: own(0, MAX_OUTPOSTS) });
		const landed = landActive(single, VENUS);
		expect(landed.phase).toBe("awaiting-end");

		const availability = getUpgradeAvailability(landed, 0, property(VENUS));
		expect(availability.allowed).toBe(false);
		expect(availability.reason).toContain("color pair");
	});

	it("builds the tier-4 Starbase when the pair is complete", () => {
		const base = withOwnership(createGame(2), {
			[VENUS]: own(0, MAX_OUTPOSTS),
			[MERCURY]: own(0),
		});
		const landed = landActive(base, VENUS);
		expect(landed.phase).toBe("awaiting-upgrade");

		const starbase = buildUpgrade(landed);
		expect(starbase.ownership[VENUS]?.upgrades).toBe(STARBASE_TIER);
		expect(starbase.phase).toBe("awaiting-end");
		expect(getActivePlayer(starbase).credits).toBe(1450);
		expect(starbase.log.at(-1)?.message).toContain("Starbase");
	});

	it("blocks upgrades when credits are short or the sector is mortgaged", () => {
		const broke = withOwnership(withActive(createGame(2), { credits: 10 }), { [VENUS]: own(0) });
		expect(getUpgradeAvailability(broke, 0, property(VENUS)).allowed).toBe(false);

		const mortgaged = withOwnership(createGame(2), { [VENUS]: own(0, 1, true) });
		expect(getUpgradeAvailability(mortgaged, 0, property(VENUS)).reason).toContain("Mortgaged");
	});

	it("does not allow building on a rival's planet", () => {
		const rival = withOwnership(createGame(2), { [VENUS]: own(1) });
		const landed = landActive(rival, VENUS);
		expect(getUpgradeAvailability(landed, 0, property(VENUS)).allowed).toBe(false);
	});

	it("finishes the prompt without building and rejects off-landing builds", () => {
		const landed = landActive(withOwnership(createGame(2), { [VENUS]: own(0) }), VENUS);
		const done = finishUpgrade(landed);
		expect(done.phase).toBe("awaiting-end");
		expect(done.ownership[VENUS]?.upgrades).toBe(0);
		expect(buildUpgrade(done)).toBe(done);
		expect(buildUpgrade(landed, MARS)).toBe(landed);
	});
});

describe("liquidation and bankruptcy", () => {
	function debtState() {
		const base = createGame(2);
		const debtor = withCurrent(
			{
				...base,
				players: base.players.map((player, index) =>
					index === 1 ? { ...player, credits: 100 } : player,
				),
			},
			1,
		);
		const owned = withOwnership(debtor, {
			[VENUS]: own(0, STARBASE_TIER),
			[MERCURY]: own(0),
		});
		return landActive(owned, VENUS);
	}

	it("enters liquidation when rent exceeds the debtor's credits", () => {
		const state = debtState();
		expect(state.phase).toBe("awaiting-liquidation");
		expect(state.pendingDebt).toEqual({
			debtorId: 1,
			creditorId: 0,
			amount: 560,
			reason: "rent on Venus",
		});
		expect(getActivePlayer(state).credits).toBe(100);
	});

	it("sells upgrades at 50% until the debt can be settled", () => {
		const withAssets = withOwnership(debtState(), {
			[VENUS]: own(0, STARBASE_TIER),
			[MERCURY]: own(0),
			[MARS]: own(1, 3),
		});
		const afterFirst = sellUpgrade(withAssets, MARS);
		expect(afterFirst.ownership[MARS]?.upgrades).toBe(2);
		expect(getActivePlayer(afterFirst).credits).toBe(125);
		expect(afterFirst.phase).toBe("awaiting-liquidation");
		expect(afterFirst.pendingDebt?.amount).toBe(560);

		let state = afterFirst;
		for (let level = 0; level < 2; level += 1) {
			state = sellUpgrade(state, MARS);
		}
		expect(state.ownership[MARS]?.upgrades).toBe(0);
		expect(getActivePlayer(state).credits).toBe(175);
		expect(state.phase).toBe("awaiting-liquidation");
	});

	it("mortgages a sector for 50% and settles the debt when covered", () => {
		const base = withCurrent(
			withOwnership(
				{
					...createGame(2),
					players: createGame(2).players.map((player, index) =>
						index === 1 ? { ...player, credits: 100 } : player,
					),
				},
				{ [CERES]: own(1) },
			),
			1,
		);
		const state: GameState = {
			...base,
			phase: "awaiting-liquidation",
			pendingDebt: { debtorId: 1, creditorId: 0, amount: 150, reason: "rent on Mars" },
		};

		const mortgaged = mortgageProperty(state, CERES);
		expect(mortgaged.ownership[CERES]?.mortgaged).toBe(true);
		expect(mortgaged.ownership[CERES]?.upgrades).toBe(0);
		expect(mortgaged.pendingDebt).toBeNull();
		expect(mortgaged.phase).toBe("awaiting-end");
		expect(getActivePlayer(mortgaged).credits).toBe(100 + 70 - 150);
		expect(mortgaged.players[0]?.credits).toBe(1500 + 150);
		expect(mortgaged.log.some((entry) => entry.message.includes("settled 150 CR"))).toBe(true);
	});

	it("rejects liquidation actions from the wrong player or phase", () => {
		const state = withOwnership(createGame(2), { [VENUS]: own(0, 2) });
		expect(sellUpgrade(state, VENUS)).toBe(state);
		expect(mortgageProperty(state, VENUS)).toBe(state);
		expect(declareBankruptcy(state)).toBe(state);
	});

	it("declares bankruptcy, transfers credits, releases sectors, and ends the game", () => {
		const state = withOwnership(debtState(), {
			[VENUS]: own(0, STARBASE_TIER),
			[MERCURY]: own(0),
			[MARS]: own(1, 2),
			[CERES]: own(1),
		});
		const deed = structuredClone(state);
		const result = declareBankruptcy(state);

		expect(state).toEqual(deed);
		expect(result.phase).toBe("awaiting-roll");
		expect(result.status).toBe("finished");
		expect(result.winnerId).toBe(0);
		expect(result.players[1]?.bankrupt).toBe(true);
		expect(result.players[1]?.credits).toBe(0);
		expect(result.players[0]?.credits).toBe(1500 + 100);
		expect(result.ownership[MARS]).toBeUndefined();
		expect(result.ownership[CERES]).toBeUndefined();
		expect(result.ownership[VENUS]?.ownerId).toBe(0);
		expect(result.pendingDebt).toBeNull();
		expect(result.log.some((entry) => entry.kind === "victory")).toBe(true);
		expect(result.log.some((entry) => entry.kind === "bankruptcy")).toBe(true);
	});

	it("skips the eliminated pilot in a three-player rotation", () => {
		const base = createGame(3);
		const landed = landActive(
			withPlayers(base, (player) => (player.id === 1 ? { ...player, credits: 0 } : player)),
			13,
		);
		// Europa is unowned at this point, so force a debtor scenario instead.
		const seeded: GameState = {
			...landed,
			ownership: { ...landed.ownership, 13: own(0, STARBASE_TIER), 12: own(0) },
			players: landed.players.map((player, index) =>
				index === 1 ? { ...player, credits: 10 } : { ...player },
			),
			currentPlayerIndex: 1,
			phase: "awaiting-liquidation",
			pendingDebt: { debtorId: 1, creditorId: 0, amount: 640, reason: "rent on Europa" },
		};

		const result = declareBankruptcy(seeded);
		expect(result.status).toBe("playing");
		expect(result.winnerId).toBeNull();
		expect(result.players[1]?.bankrupt).toBe(true);
		expect(result.currentPlayerIndex).toBe(2);
		expect(result.turn).toBe(seeded.turn + 1);
		expect(result.log.at(-1)?.message).toContain("Turn passes to Nova");
	});

	it("ignores end-turn while waiting for a liquidation decision", () => {
		const state = debtState();
		expect(endTurn(state)).toBe(state);
	});
});
