import { describe, expect, it } from "vitest";
import { createGame, rollDiceAndMove } from "$lib/engine/game";
import { BLACK_HOLE_MAX_TURNS } from "$lib/engine/rules";
import type { CardId, Dice, GameState } from "$lib/engine/types";
import { assertGameState } from "$lib/engine/validation";
import { assertSavedCardQueue, type SavedCardQueueSession } from "./card-queue";
import { createScenario } from "./scenarios";

function session(queue: readonly Dice[], cards: readonly CardId[]): SavedCardQueueSession {
	return { dice: { queue, strict: true }, cards };
}

function liquidationWithOwnedAssets(count: number): GameState {
	let state = createGame(2);
	const rentIndex = 2;
	const ownedIndexes = new Set(
		state.assets
			.filter((asset) => asset.spaceIndex !== rentIndex)
			.slice(0, count)
			.map((asset) => asset.spaceIndex),
	);
	state = {
		...state,
		players: state.players.map((player) =>
			player.id === 0 ? { ...player, position: 0, credits: 0 } : player,
		),
		assets: state.assets.map((asset) => {
			if (asset.spaceIndex === rentIndex)
				return { ...asset, ownerId: 1, tier: 0, mortgaged: false };
			if (ownedIndexes.has(asset.spaceIndex)) {
				return { ...asset, ownerId: 0, tier: 0, mortgaged: false };
			}
			return { ...asset, ownerId: null, tier: 0, mortgaged: false };
		}),
	};
	return rollDiceAndMove(state, [1, 1]);
}

function finalPaymentState(): GameState {
	let state = createGame(2);
	const subspace = state.decks["subspace-transmission"];
	state = {
		...state,
		players: state.players.map((player) =>
			player.id === 0
				? {
						...player,
						position: 14,
						inBlackHole: true,
						blackHoleTurns: BLACK_HOLE_MAX_TURNS,
						credits: 1500,
						heldCards: ["escape-thrusters"],
					}
				: player,
		),
		decks: {
			...state.decks,
			"subspace-transmission": {
				...subspace,
				draw: subspace.draw.filter((card) => card !== "escape-thrusters"),
			},
		},
		phase: { status: "black-hole-payment", dice: [1, 3] },
	};
	return state;
}

describe("deterministic saved card queue replay", () => {
	it("checks the draw after a pending purchase", () => {
		const state = rollDiceAndMove(createGame(2), [1, 1]);
		expect(state.phase.status).toBe("purchase");
		expect(() => assertSavedCardQueue(state, session([[2, 2]], ["hull-repair"]))).toThrow(
			/not drawable/,
		);
		expect(() => assertSavedCardQueue(state, session([[2, 2]], ["solar-wind"]))).not.toThrow();
	});

	it("checks later preferences after resolving an earlier card", () => {
		const state = createScenario("repeat-card", 2);
		expect(() =>
			assertSavedCardQueue(
				state,
				session(
					[
						[1, 1],
						[1, 1],
					],
					["solar-wind", "hull-repair"],
				),
			),
		).toThrow(/not drawable/);
		expect(() =>
			assertSavedCardQueue(
				state,
				session(
					[
						[1, 1],
						[1, 1],
					],
					["solar-wind", "solar-wind"],
				),
			),
		).not.toThrow();
	});

	it("allows a held Escape Thrusters preference when using it returns the card", () => {
		let state = finalPaymentState();
		const subspace = state.decks["subspace-transmission"];
		state = {
			...state,
			decks: {
				...state.decks,
				"subspace-transmission": {
					...subspace,
					draw: [],
					discard: subspace.draw.filter((card) => card !== "escape-thrusters"),
				},
			},
			phase: { status: "black-hole-payment", dice: [5, 6] },
		};
		expect(() => assertGameState(state)).not.toThrow();
		expect(() =>
			assertSavedCardQueue(state, session([[1, 1]], ["escape-thrusters"])),
		).not.toThrow();
	});

	it("checks both legal final Black Hole payment paths", () => {
		const state = finalPaymentState();
		expect(() => assertGameState(state)).not.toThrow();
		expect(() => assertSavedCardQueue(state, session([[1, 1]], ["hull-repair"]))).toThrow(
			/not drawable/,
		);
		expect(() => assertSavedCardQueue(state, session([[1, 1]], ["solar-wind"]))).not.toThrow();
	});

	it("fails closed when strict liquidation replay exceeds its bounds", { timeout: 100 }, () => {
		const state = liquidationWithOwnedAssets(19);
		expect(state.phase.status).toBe("liquidation");
		expect(state.assets.filter((asset) => asset.ownerId === 0)).toHaveLength(19);
		expect(() => assertSavedCardQueue(state, session([[2, 2]], ["solar-wind"]))).toThrow(
			/not drawable/,
		);
	});

	it("rejects an undrawable queue when bounded liquidation replay cannot prove it", {
		timeout: 100,
	}, () => {
		const state = liquidationWithOwnedAssets(19);
		expect(() => assertSavedCardQueue(state, session([[2, 2]], ["hull-repair"]))).toThrow(
			/not drawable/,
		);
	});

	it("rejects a later bad card even when ending the trapped turn is legal", () => {
		const trapped = rollDiceAndMove(createScenario("escape", 2), [5, 6]);
		expect(trapped.phase.status).toBe("black-hole-payment");
		expect(() => assertSavedCardQueue(trapped, session([[1, 1]], ["solar-wind"]))).toThrow(
			/not drawable/,
		);
	});
});
