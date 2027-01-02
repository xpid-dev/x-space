import { describe, expect, it } from "vitest";
import { applyAiAction, chooseAiAction } from "./ai";
import { passPurchase } from "./economy";
import { createGame, defaultPlayerSetup } from "./game";
import type { GameState } from "./types";

function mixedGame(): GameState {
	return createGame(
		2,
		{
			players: [
				defaultPlayerSetup(0),
				{ ...defaultPlayerSetup(1), controller: { type: "ai", profile: "aggressive" } },
			],
			modifiers: { quickStart: false, turnLimit: false, hostileTakeover: false },
		},
		() => 0.5,
	);
}

function purchase(credits = 1500): GameState {
	const state = mixedGame();
	return {
		...state,
		players: state.players.map((player, index) =>
			index === 0
				? { ...player, position: 2, credits }
				: { ...player, credits: index === 1 ? credits : player.credits },
		),
		phase: "purchase",
		resolution: { kind: "purchase", playerId: 0, space: 2 },
	};
}

describe("AI auction and trade decision seats", () => {
	it("lets an AI bidder act behind a Human origin and never exceeds cash", () => {
		const state = passPurchase(purchase()).state;
		expect(state.phase).toBe("auction");
		const action = chooseAiAction(state);
		expect(action).toEqual({ type: "auction-bid", amount: 10 });
		const result = applyAiAction(state, action ?? { type: "auction-drop" });
		expect(result.state.phase).toBe("end-turn");
		expect(result.state.holdings[2]).toMatchObject({ ownerId: 1 });
		expect(result.state.players[1]?.credits).toBe(1490);
	});

	it("drops rather than bidding above an AI bidder's available reserve", () => {
		const base = createGame(3, undefined, () => 0.5);
		const state: GameState = {
			...base,
			players: base.players.map((player, index) => ({
				...player,
				position: index === 0 ? 2 : player.position,
				credits: index === 1 ? 15 : player.credits,
				controller: index === 1 ? { type: "ai", profile: "aggressive" } : { type: "human" },
			})),
			phase: "purchase",
			resolution: { kind: "purchase", playerId: 0, space: 2 },
		};
		const auction = passPurchase(state).state;
		if (auction.phase !== "auction") throw new Error("Expected auction");
		const capped: GameState = {
			...auction,
			resolution: {
				...auction.resolution,
				currentBid: 20,
				highBidderId: 2,
				currentBidderId: 1,
			},
		};
		expect(chooseAiAction(capped)).toEqual({ type: "auction-drop" });
	});
});
