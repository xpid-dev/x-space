import { describe, expect, it } from "vitest";
import { executeAction } from "./actions";
import { applyAiAction, chooseAiAction } from "./ai";
import { ESCAPE_THRUSTER_ID } from "./cards";
import {
	createGame,
	DEFAULT_MODIFIERS,
	defaultPlayerSetup,
	FUEL_ESCAPE_COST,
	rollDiceAndMove,
} from "./game";
import { validateGameState } from "./save";
import type { GameState } from "./types";

function gameWithController(profile: "conservative" | "aggressive" = "aggressive"): GameState {
	return createGame(
		2,
		{
			players: [
				{ ...defaultPlayerSetup(0), controller: { type: "ai", profile } },
				defaultPlayerSetup(1),
			],
			modifiers: { ...DEFAULT_MODIFIERS },
		},
		() => 0.5,
	);
}

function at(
	state: GameState,
	position: GameState["players"][number]["position"],
	credits = 1_500,
): GameState {
	return {
		...state,
		players: state.players.map((player, index) =>
			index === 0 ? { ...player, position, credits } : player,
		),
	};
}

function trapped(credits = 1_500, turns = 0): GameState {
	const base = at(gameWithController(), 14, credits);
	return {
		...base,
		players: base.players.map((player, index) =>
			index === 0
				? { ...player, position: 14, credits, inBlackHole: true, blackHoleTurns: turns }
				: player,
		),
	};
}

function purchase(credits: number, pair = false): GameState {
	let state = at(gameWithController(), 0, 1_500);
	if (pair) {
		state = {
			...state,
			holdings: {
				...state.holdings,
				1: { status: "owned", ownerId: 0, kind: "property", tier: 0, mortgaged: false },
			},
		};
	}
	const rolled = rollDiceAndMove(state, [1, 1]).state;
	if (rolled.phase !== "purchase") throw new Error("Expected purchase fixture");
	return {
		...rolled,
		players: rolled.players.map((player) => (player.id === 0 ? { ...player, credits } : player)),
	};
}

function management(tier: 0 | 3 | 4 = 0, mortgaged = false, credits = 1_000): GameState {
	const base = at(gameWithController(), 1, credits);
	return {
		...base,
		phase: "upgrade",
		resolution: { kind: "upgrade", playerId: 0, space: 1 },
		holdings: {
			...base.holdings,
			1: { status: "owned", ownerId: 0, kind: "property", tier, mortgaged },
			2: { status: "owned", ownerId: 0, kind: "property", tier: 0, mortgaged: false },
		},
	};
}

function galaxyPurchase(credits: number, ownedGates = 0): GameState {
	const base = at(gameWithController(), 0, credits);
	let holdings: GameState["holdings"] = { ...base.holdings };
	const gateIndices = [10, 17, 24] as const;
	for (let gate = 0; gate < ownedGates; gate += 1) {
		const index = gateIndices[gate];
		if (index === undefined) continue;
		holdings = {
			...holdings,
			[index]: { status: "owned", ownerId: 0, kind: "galaxy", mortgaged: false },
		};
	}
	return {
		...base,
		phase: "purchase",
		resolution: { kind: "purchase", playerId: 0, space: 3 },
		holdings,
	};
}

function liquidation(credits: number, amount = 100): GameState {
	const base = at(gameWithController(), 1, credits);
	return {
		...base,
		phase: "liquidation",
		resolution: {
			kind: "liquidation",
			debtorId: 0,
			creditorId: 1,
			space: 1,
			amount,
			reason: "rent",
		},
	};
}

describe("deterministic AI decisions", () => {
	it("does not choose for Human or victory and rejects AI execution for Human seats", () => {
		const human = createGame(2, undefined, () => 0.5);
		const snapshot = structuredClone(human);
		expect(chooseAiAction(human)).toBeNull();
		expect(() => applyAiAction(human, { type: "roll" })).toThrow("AI-controlled");
		expect(human).toEqual(snapshot);
		const victory: GameState = {
			...human,
			phase: "victory",
			resolution: { kind: "victory", winnerId: 0, reason: "elimination" },
		};
		expect(chooseAiAction(victory)).toBeNull();
	});

	it("passes unaffordable purchases and diverges on reserve thresholds", () => {
		const poor = purchase(50);
		expect(chooseAiAction(poor, "aggressive")).toEqual({ type: "pass" });
		const state = purchase(300);
		expect(chooseAiAction(state, "aggressive")).toEqual({ type: "purchase" });
		expect(chooseAiAction(state, "conservative")).toEqual({ type: "pass" });
		expect(chooseAiAction(purchase(300, true), "conservative")).toEqual({ type: "pass" });
		expect(chooseAiAction(purchase(560, true), "conservative")).toEqual({ type: "purchase" });
	});

	it("scores Warp Gates by owned count without spending the Conservative reserve", () => {
		expect(chooseAiAction(galaxyPurchase(380), "aggressive")).toEqual({ type: "pass" });
		expect(chooseAiAction(galaxyPurchase(380, 1), "aggressive")).toEqual({ type: "purchase" });
		expect(chooseAiAction(galaxyPurchase(700), "conservative")).toEqual({ type: "purchase" });
		expect(chooseAiAction(galaxyPurchase(679), "conservative")).toEqual({ type: "pass" });
	});

	it("builds safe structures, requires a pair for Starbase, and skips unsafe upgrades", () => {
		expect(chooseAiAction(management(0), "aggressive")).toEqual({ type: "upgrade" });
		expect(chooseAiAction(management(0, false, 100), "aggressive")).toEqual({
			type: "mortgage",
			space: 1,
		});
		expect(chooseAiAction(management(4, false, 100), "aggressive")).toEqual({ type: "skip" });
		expect(chooseAiAction(management(3), "aggressive")).toEqual({ type: "upgrade" });
		const base = management(3);
		const noPair: GameState = { ...base, holdings: { ...base.holdings, 2: { status: "unowned" } } };
		expect(chooseAiAction(noPair, "aggressive")).toEqual({ type: "skip" });
		expect(chooseAiAction(management(4), "aggressive")).toEqual({ type: "skip" });
	});

	it("refinances only when safe and never oscillates mortgage/refinance", () => {
		const base = at(gameWithController(), 3, 1_000);
		const manage: GameState = {
			...base,
			phase: "manage",
			resolution: { kind: "manage", playerId: 0, space: 3 },
			holdings: {
				...base.holdings,
				3: { status: "owned", ownerId: 0, kind: "galaxy", mortgaged: true },
			},
		};
		expect(chooseAiAction(manage, "aggressive")).toEqual({ type: "refinance", space: 3 });
		const refinance = applyAiAction(manage, { type: "refinance", space: 3 }).state;
		expect(refinance.phase).toBe("manage");
		expect(chooseAiAction(refinance)).toEqual({ type: "skip" });
		const poor = {
			...manage,
			players: manage.players.map((player, index) =>
				index === 0 ? { ...player, credits: 150 } : player,
			),
		};
		expect(chooseAiAction(poor)).toEqual({ type: "skip" });
		const liquidity = {
			...manage,
			holdings: {
				...manage.holdings,
				3: { status: "owned" as const, ownerId: 0, kind: "galaxy" as const, mortgaged: false },
			},
			players: manage.players.map((player, index) =>
				index === 0 ? { ...player, credits: 100 } : player,
			),
		};
		expect(chooseAiAction(liquidity)).toEqual({ type: "mortgage", space: 3 });
		const mortgaged = applyAiAction(liquidity, { type: "mortgage", space: 3 }).state;
		expect(chooseAiAction(mortgaged)).toEqual({ type: "skip" });
	});

	it("chooses thruster, fuel, and doubles escape without scoring RNG consumption", () => {
		expect(chooseAiAction(trapped(1_000), "conservative")).toEqual({ type: "pay-fuel" });
		expect(chooseAiAction(trapped(300), "aggressive")).toEqual({ type: "pay-fuel" });
		expect(chooseAiAction(trapped(300), "conservative")).toEqual({ type: "roll" });
		expect(chooseAiAction(trapped(50, 2), "conservative")).toEqual({ type: "pay-fuel" });
		const base = trapped(0);
		const withThruster: GameState = {
			...base,
			players: base.players.map((player, index) =>
				index === 0 ? { ...player, escapeThrusters: [ESCAPE_THRUSTER_ID] } : player,
			),
		};
		expect(chooseAiAction(withThruster)).toEqual({ type: "thruster" });
		const rolled = applyAiAction(trapped(1_000), { type: "roll" }, { dice: [1, 1] });
		expect(rolled.dice).toEqual([1, 1]);
		expect(rolled.flight?.events.some((event) => event.type === "black-hole-escape")).toBe(true);
	});

	it("accepts valuable takeovers and declines unsafe ones", () => {
		const base = at(gameWithController(), 1, 400);
		const takeover: GameState = {
			...base,
			phase: "takeover",
			resolution: { kind: "takeover", playerId: 0, sellerId: 1, space: 1, price: 120 },
			modifiers: { ...base.modifiers, hostileTakeover: true },
			holdings: {
				...base.holdings,
				1: { status: "owned", ownerId: 1, kind: "property", tier: 0, mortgaged: false },
			},
		};
		expect(chooseAiAction(takeover, "aggressive")).toEqual({ type: "takeover-accept" });
		expect(chooseAiAction(takeover, "conservative")).toEqual({ type: "takeover-decline" });
		const poor = {
			...takeover,
			players: takeover.players.map((player, index) =>
				index === 0 ? { ...player, credits: 100 } : player,
			),
		};
		expect(chooseAiAction(poor)).toEqual({ type: "takeover-decline" });
	});

	it("pays, liquidates lowest-impact structures, mortgages, uses thrusters, and declares bankruptcy", () => {
		expect(chooseAiAction(liquidation(100))).toEqual({ type: "pay-debt" });
		const sellingBase = liquidation(0);
		const selling: GameState = {
			...sellingBase,
			holdings: {
				...sellingBase.holdings,
				1: { status: "owned", ownerId: 0, kind: "property", tier: 2, mortgaged: false },
			},
		};
		expect(chooseAiAction(selling)).toEqual({ type: "sell", space: 1 });
		const sold = applyAiAction(selling, { type: "sell", space: 1 }).state;
		expect(sold.players[0]?.credits).toBe(15);
		expect(chooseAiAction(sold)).toEqual({ type: "sell", space: 1 });
		const mortgagedBase = liquidation(0);
		const mortgaged: GameState = {
			...mortgagedBase,
			holdings: {
				...mortgagedBase.holdings,
				1: { status: "owned", ownerId: 0, kind: "property", tier: 0, mortgaged: false },
			},
		};
		expect(chooseAiAction(mortgaged)).toEqual({ type: "mortgage", space: 1 });
		const fuelBase = liquidation(0, 50);
		const fuel: GameState = {
			...fuelBase,
			phase: "liquidation",
			resolution: {
				kind: "liquidation",
				debtorId: 0,
				creditorId: null,
				space: 14,
				amount: 50,
				reason: "fee",
			},
			players: fuelBase.players.map((player, index) =>
				index === 0
					? { ...player, inBlackHole: true, escapeThrusters: [ESCAPE_THRUSTER_ID] }
					: player,
			),
		};
		expect(chooseAiAction(fuel)).toEqual({ type: "thruster" });
		const empty = liquidation(0);
		expect(chooseAiAction(empty)).toEqual({ type: "bankrupt" });
		expect(applyAiAction(empty, { type: "bankrupt" }).state.phase).toBe("victory");
	});

	it("uses the canonical fuel cost in the shared dispatcher", () => {
		const result = executeAction(trapped(100), { type: "pay-fuel" });
		expect(result.movementEvents).toContainEqual({
			type: "fuel-paid",
			playerId: 0,
			amount: FUEL_ESCAPE_COST,
		});
	});

	it("keeps decisions immutable and validates every simulated state", () => {
		const state = purchase(300);
		const snapshot = structuredClone(state);
		const action = chooseAiAction(state);
		expect(action).not.toBeNull();
		expect(state).toEqual(snapshot);
		if (!action) throw new Error("Expected an AI action");
		const next = applyAiAction(state, action).state;
		expect(validateGameState(next)).toEqual(next);
	});
});
