import { describe, expect, it } from "vitest";
import { AI_PROFILES, chooseAiAction } from "./ai";
import { createGame } from "./game";
import type { AiProfile, GameState, PendingAction, PlayerId } from "./types";

const rng = () => 0;

function aiState(profile: AiProfile, patch: (state: GameState) => GameState): GameState {
	const base = createGame(2, {
		rng: () => 0.5,
		players: [
			{ name: "Ada", color: "#22d3ee", icon: "rocket", controller: "ai", aiProfile: profile },
			{ name: "Bo", color: "#f472b6", icon: "satellite" },
		],
	});
	return patch(base);
}

function withPlayer(
	state: GameState,
	id: PlayerId,
	changes: Partial<GameState["players"][number]>,
): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === id ? { ...p, ...changes } : p)),
	};
}

function withPending(state: GameState, pending: PendingAction): GameState {
	return { ...state, pendingAction: pending };
}

function own(
	state: GameState,
	index: number,
	ownerId: PlayerId,
	outposts: 0 | 1 | 2 | 3 = 0,
	starbase = false,
): GameState {
	return {
		...state,
		ownership: {
			...state.ownership,
			[index]: { ownerId, outposts, starbase, mortgaged: false },
		},
	};
}

describe("chooseAiAction pacing", () => {
	it("rolls when unrolled and ends the turn once rolled", () => {
		expect(
			chooseAiAction(
				aiState("aggressive", (s) => s),
				rng,
			),
		).toEqual({ type: "roll" });
		expect(
			chooseAiAction(
				aiState("aggressive", (s) => ({ ...s, hasRolled: true })),
				rng,
			),
		).toEqual({
			type: "end-turn",
		});
	});

	it("dismisses cards and falls back to conservative for a human seat", () => {
		const card = withPending(
			aiState("conservative", (s) => s),
			{
				type: "card",
				playerId: 0,
				deck: "subspace",
				cardId: "subspace:research-grant",
			},
		);
		expect(chooseAiAction(card, rng)).toEqual({ type: "dismiss-card" });
		const human = createGame(2, { rng: () => 0.5 });
		expect(chooseAiAction(human, rng)).toEqual({ type: "roll" });
	});

	it("is pure: the input state is untouched", () => {
		const state = withPending(
			withPlayer(
				aiState("aggressive", (s) => s),
				0,
				{ credits: 500 },
			),
			{
				type: "buy",
				playerId: 0,
				index: 1,
			},
		);
		const before = JSON.stringify(state);
		chooseAiAction(state, rng);
		expect(JSON.stringify(state)).toBe(before);
	});
});

describe("buy / pass", () => {
	const buyMercury = (
		profile: AiProfile,
		credits: number,
		extra: (s: GameState) => GameState = (s) => s,
	) =>
		withPending(
			extra(
				withPlayer(
					aiState(profile, (s) => s),
					0,
					{ credits },
				),
			),
			{
				type: "buy",
				playerId: 0,
				index: 1,
			},
		);

	it("both profiles complete a color pair", () => {
		for (const profile of ["conservative", "aggressive"] as const) {
			expect(
				chooseAiAction(
					buyMercury(profile, 1500, (s) => own(s, 2, 0)),
					rng,
				),
			).toEqual({ type: "buy" });
		}
	});

	it("diverge on a singleton: aggressive buys, conservative passes", () => {
		expect(chooseAiAction(buyMercury("aggressive", 500), rng)).toEqual({ type: "buy" });
		expect(chooseAiAction(buyMercury("conservative", 500), rng)).toEqual({ type: "pass" });
	});

	it("diverge on a first Galaxy and respect the reserve", () => {
		const galaxy = (profile: AiProfile, credits: number) =>
			withPending(
				withPlayer(
					aiState(profile, (s) => s),
					0,
					{ credits },
				),
				{
					type: "buy",
					playerId: 0,
					index: 3,
				},
			);
		expect(chooseAiAction(galaxy("aggressive", 1500), rng)).toEqual({ type: "buy" });
		expect(chooseAiAction(galaxy("conservative", 1500), rng)).toEqual({ type: "pass" });
		expect(chooseAiAction(galaxy("aggressive", 210), rng)).toEqual({ type: "pass" }); // 210-200 < 150 reserve
	});

	it("passes when it cannot afford the price", () => {
		expect(chooseAiAction(buyMercury("aggressive", 50), rng)).toEqual({ type: "pass" });
	});
});

describe("upgrades", () => {
	const upgrade = (
		profile: AiProfile,
		credits: number,
		outposts: 0 | 1 | 2 | 3 = 0,
		mate = false,
	) =>
		withPending(
			mate
				? own(
						own(
							withPlayer(
								aiState(profile, (s) => s),
								0,
								{ credits },
							),
							1,
							0,
							outposts,
						),
						2,
						0,
					)
				: own(
						withPlayer(
							aiState(profile, (s) => s),
							0,
							{ credits },
						),
						1,
						0,
						outposts,
					),
			{ type: "upgrade", playerId: 0, index: 1 },
		);

	it("diverge on a plain Outpost when only the aggressive reserve fits", () => {
		expect(chooseAiAction(upgrade("aggressive", 300), rng)).toEqual({ type: "build" });
		expect(chooseAiAction(upgrade("conservative", 300), rng)).toEqual({ type: "skip" });
		expect(chooseAiAction(upgrade("conservative", 1000), rng)).toEqual({ type: "build" });
	});

	it("aggressive builds a Starbase at half reserve; conservative does not", () => {
		expect(chooseAiAction(upgrade("aggressive", 200, 3, true), rng)).toEqual({ type: "build" });
		expect(chooseAiAction(upgrade("conservative", 200, 3, true), rng)).toEqual({ type: "skip" });
	});
});

describe("Black Hole escape", () => {
	const trapped = (profile: AiProfile, credits: number, turns: number, thrusters = false) => ({
		...withPlayer(
			aiState(profile, (s) => s),
			0,
			{
				inBlackHole: true,
				blackHoleTurns: turns,
				credits,
			},
		),
		heldCards: thrusters ? { 0: ["subspace:escape-thrusters"] } : {},
	});

	it("conservative uses thrusters once trapped, aggressive only when fuel would be paid", () => {
		expect(chooseAiAction(trapped("conservative", 100, 1, true), rng)).toEqual({
			type: "use-thrusters",
		});
		expect(chooseAiAction(trapped("aggressive", 100, 1, true), rng)).toEqual({ type: "roll" });
		expect(chooseAiAction(trapped("aggressive", 300, 1, true), rng)).toEqual({
			type: "use-thrusters",
		});
		// First trap: thrusters are preserved while a roll is free.
		expect(chooseAiAction(trapped("conservative", 100, 0, true), rng)).toEqual({ type: "roll" });
	});

	it("pays fuel only above the profile threshold, otherwise rolls", () => {
		expect(chooseAiAction(trapped("conservative", 500, 0), rng)).toEqual({ type: "pay-fuel" });
		expect(chooseAiAction(trapped("conservative", 100, 0), rng)).toEqual({ type: "roll" });
		expect(chooseAiAction(trapped("aggressive", 200, 0), rng)).toEqual({ type: "pay-fuel" });
		expect(chooseAiAction(trapped("aggressive", 100, 0), rng)).toEqual({ type: "roll" });
	});

	it("ends the turn once it has already rolled while trapped", () => {
		const state = { ...trapped("aggressive", 1500, 1, true), hasRolled: true };
		expect(chooseAiAction(state, rng)).toEqual({ type: "end-turn" });
	});
});

describe("hostile takeover", () => {
	const takeover = (profile: AiProfile, credits: number, mate = false) =>
		withPending(
			mate
				? own(
						withPlayer(
							aiState(profile, (s) => s),
							0,
							{ credits },
						),
						2,
						0,
					)
				: withPlayer(
						aiState(profile, (s) => s),
						0,
						{ credits },
					),
			{ type: "takeover", playerId: 0, creditorId: 1, index: 1, amount: 120 },
		);

	it("buys pair completions in both profiles", () => {
		for (const profile of ["conservative", "aggressive"] as const) {
			expect(chooseAiAction(takeover(profile, 1500, true), rng)).toEqual({ type: "takeover" });
		}
	});

	it("aggressive buys cheap non-pair takeovers; conservative passes", () => {
		expect(chooseAiAction(takeover("aggressive", 500), rng)).toEqual({ type: "takeover" });
		expect(chooseAiAction(takeover("conservative", 1500), rng)).toEqual({ type: "pass-takeover" });
		expect(chooseAiAction(takeover("aggressive", 200), rng)).toEqual({ type: "pass-takeover" }); // reserve
	});
});

describe("liquidation", () => {
	const liquidation = (state: GameState) =>
		withPending(state, { type: "liquidation", playerId: 0, creditorId: 1, amount: 500, index: 5 });

	it("sells the lowest-price built property before mortgaging anything", () => {
		const state = liquidation(
			own(
				own(
					aiState("aggressive", (s) => s),
					1,
					0,
					1,
				),
				2,
				0,
			),
		);
		expect(chooseAiAction(state, rng)).toEqual({ type: "sell-upgrade", index: 1 });
	});

	it("mortgages the lowest-price unbuilt property", () => {
		const state = liquidation(
			own(
				own(
					own(
						aiState("aggressive", (s) => s),
						8,
						0,
					),
					2,
					0,
				),
				5,
				0,
			),
		);
		expect(chooseAiAction(state, rng)).toEqual({ type: "mortgage", index: 2 });
	});

	it("declares bankruptcy only when nothing liquidatable remains", () => {
		expect(chooseAiAction(liquidation(aiState("aggressive", (s) => s)), rng)).toEqual({
			type: "bankrupt",
		});
	});
});

describe("profile definitions", () => {
	it("expose distinct reserves and thresholds", () => {
		expect(AI_PROFILES.conservative.reserve).toBeGreaterThan(AI_PROFILES.aggressive.reserve);
		expect(AI_PROFILES.conservative.buyThreshold).toBeGreaterThan(
			AI_PROFILES.aggressive.buyThreshold,
		);
		expect(AI_PROFILES.conservative.label).not.toBe(AI_PROFILES.aggressive.label);
	});
});
