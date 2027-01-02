import { describe, expect, it } from "vitest";
import { bidAuction, dropAuctionBidder, startAuction } from "./auction";
import { passPurchase, resolveLanding } from "./economy";
import { createGame } from "./game";
import { validateGameState } from "./save";
import type { GameState, PurchasableIndex, SpaceIndex } from "./types";

function landing(
	space: PurchasableIndex = 2,
	count: 2 | 3 | 4 = 2,
	credits: readonly number[] = [],
): GameState {
	const state = createGame(count, undefined, () => 0.5);
	return {
		...state,
		players: state.players.map((player, index) => ({
			...player,
			position: index === 0 ? (space as SpaceIndex) : player.position,
			credits: credits[index] ?? player.credits,
		})),
		phase: "purchase",
		resolution: { kind: "purchase", playerId: 0, space },
	};
}

function auction(state: GameState) {
	if (state.phase !== "auction") throw new Error("Expected an auction");
	return state.resolution;
}

describe("orbital auctions", () => {
	it("starts after a pass in seat order and excludes the origin", () => {
		const state = passPurchase(landing(2, 3)).state;
		expect(state.phase).toBe("auction");
		expect(auction(state)).toMatchObject({
			originPlayerId: 0,
			space: 2,
			bidders: [1, 2],
			currentBidderId: 1,
			currentBid: 0,
			increment: 10,
			reason: "passed",
		});
		expect(state.players[0]?.credits).toBe(1500);
		expect(validateGameState(state)).toEqual(state);
	});

	it("enforces custom bid bounds and rotates without changing input state", () => {
		const state = passPurchase(landing(2, 3)).state;
		const snapshot = structuredClone(state);
		expect(() => bidAuction(state, 9)).toThrow("at least 10");
		expect(() => bidAuction(state, 1_501)).toThrow("exceeds");
		expect(() => bidAuction(state, 10.5)).toThrow("at least 10");
		const bid = bidAuction(state, 10);
		expect(bid.state).not.toBe(state);
		expect(state).toEqual(snapshot);
		expect(auction(bid.state)).toMatchObject({
			currentBidderId: 2,
			highBidderId: 1,
			currentBid: 10,
		});
		expect(() => bidAuction(bid.state, 19)).toThrow("at least 20");
		expect(auction(bidAuction(bid.state, 20).state)).toMatchObject({
			currentBidderId: 1,
			highBidderId: 2,
			currentBid: 20,
		});
	});

	it("charges the sole remaining leader once and creates a base holding", () => {
		let state = passPurchase(landing(2, 3)).state;
		state = bidAuction(state, 10).state;
		state = dropAuctionBidder(state).state;
		expect(state.phase).toBe("end-turn");
		expect(state.players[1]?.credits).toBe(1490);
		expect(state.players[2]?.credits).toBe(1500);
		expect(state.holdings[2]).toEqual({
			status: "owned",
			ownerId: 1,
			kind: "property",
			tier: 0,
			mortgaged: false,
		});
		expect(state.resolution).toBeNull();
	});

	it("leaves the sector unowned after all bidders drop", () => {
		let state = passPurchase(landing()).state;
		state = dropAuctionBidder(state).state;
		expect(state.phase).toBe("end-turn");
		expect(state.holdings[2].status).toBe("unowned");
		expect(state.players.every((player) => player.credits === 1500)).toBe(true);
	});

	it("starts automatically for an unaffordable landing and skips insolvent bidders", () => {
		const base = createGame(3, undefined, () => 0.5);
		const state: GameState = {
			...base,
			players: base.players.map((player, index) => ({
				...player,
				position: index === 0 ? 2 : player.position,
				credits: index === 0 ? 0 : index === 1 ? 5 : 100,
			})),
		};
		const result = resolveLanding(state, 0);
		expect(result.state.phase).toBe("auction");
		expect(auction(result.state)).toMatchObject({
			reason: "unaffordable",
			bidders: [2],
			droppedPlayerIds: [1],
			currentBidderId: 2,
		});
		expect(result.events.map((event) => event.type)).toContain("auction-started");
	});

	it("closes safely when no solvent bidder can enter", () => {
		const state = passPurchase(landing(2, 2, [1500, 0])).state;
		expect(state.phase).toBe("end-turn");
		expect(state.holdings[2].status).toBe("unowned");
		expect(state.resolution).toBeNull();
	});

	it("resets a withdrawn leader bid and keeps a sole bidder without a bid active", () => {
		const base = passPurchase(landing(2, 4)).state;
		if (base.phase !== "auction") throw new Error("Expected auction");
		const custom: GameState = {
			...base,
			resolution: {
				...base.resolution,
				currentBidderId: 3,
				highBidderId: 1,
				currentBid: 20,
			},
		};
		const afterDrop = dropAuctionBidder(custom).state;
		expect(auction(afterDrop)).toMatchObject({
			currentBidderId: 1,
			highBidderId: 1,
			currentBid: 20,
		});
		const reset = dropAuctionBidder(afterDrop).state;
		expect(reset.phase).toBe("auction");
		expect(auction(reset)).toMatchObject({
			bidders: [2],
			currentBidderId: 2,
			highBidderId: null,
			currentBid: 0,
		});
	});

	it("round-trips pending auctions and rejects stale ownership", () => {
		const state = bidAuction(passPurchase(landing(2, 3)).state, 10).state;
		expect(validateGameState(state)).toEqual(state);
		expect(() =>
			validateGameState({
				...state,
				holdings: {
					...state.holdings,
					2: { status: "owned", ownerId: 1, kind: "property", tier: 0, mortgaged: false },
				},
			}),
		).toThrow("auction ownership");
	});

	it("rejects malformed participant lists and terminal pending auctions", () => {
		let state = passPurchase(landing(2, 4)).state;
		state = bidAuction(state, 10).state;
		state = dropAuctionBidder(state).state;
		expect(validateGameState(state)).toEqual(state);
		if (state.phase !== "auction") throw new Error("Expected auction");
		const reversed = {
			...state,
			resolution: { ...state.resolution, bidders: [2, 1, 3] },
		};
		const omitted = {
			...state,
			resolution: { ...state.resolution, bidders: [1, 3], droppedPlayerIds: [] },
		};
		const terminal = {
			...state,
			resolution: {
				...state.resolution,
				bidders: [1],
				droppedPlayerIds: [2, 3],
				currentBidderId: 1,
				highBidderId: 1,
				currentBid: 10,
			},
		};
		for (const malformed of [reversed, omitted, terminal]) {
			expect(() => validateGameState(malformed)).toThrow();
		}
	});

	it("requires a canonical entry context and matching auction reason", () => {
		const base = landing(2, 3);
		expect(() => startAuction(base, 0, 2, "unaffordable")).toThrow("affordability");
		expect(() =>
			startAuction({ ...base, phase: "roll", resolution: null }, 0, 2, "passed"),
		).toThrow("Landing auctions");
		expect(() =>
			startAuction(
				{
					...base,
					players: base.players.map((player) =>
						player.id === 0 ? { ...player, position: 3 } : player,
					),
				},
				0,
				2,
				"passed",
			),
		).toThrow("matching");
		const poor = passPurchase(landing(2, 2, [0, 1500])).state;
		expect(poor.phase).toBe("auction");
		expect(auction(poor).reason).toBe("unaffordable");
		expect(() =>
			validateGameState({ ...poor, resolution: { ...auction(poor), reason: "passed" } }),
		).toThrow("auction reason");
	});

	it("does not allow an auction origin to enter as a bidder", () => {
		const state = startAuction(landing(2, 2), 0, 2, "passed").state;
		expect(auction(state).bidders).not.toContain(0);
		expect(() => bidAuction(state, 10)).not.toThrow();
	});
});
