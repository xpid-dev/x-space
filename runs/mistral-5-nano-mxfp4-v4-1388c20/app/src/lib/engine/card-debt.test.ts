import { describe, expect, it } from "vitest";
import { resolveCard } from "./card-actions";
import { drawAt, own } from "./card-test-utils";
import { liquidationIntegrityHash } from "./debt";
import { createGame, mortgageProperty, sellUpgrade } from "./game";
import type { GameState } from "./types";
import { assertGameState } from "./validation";

function withFreshHash(state: GameState): GameState {
	if (state.phase.status !== "liquidation" || state.phase.continuation.kind !== "card") {
		throw new Error("Expected card liquidation");
	}
	const continuation = state.phase.continuation;
	return {
		...state,
		phase: {
			...state.phase,
			continuation: {
				...continuation,
				provenanceHash: liquidationIntegrityHash(state),
			},
		},
	};
}

describe("card debt validation regressions", () => {
	it("preserves original per-Outpost card debt after liquidation mutations", () => {
		let state = createGame(2);
		for (const spaceIndex of [1, 5, 8, 9]) state = own(state, spaceIndex, 0, 1);
		state = {
			...state,
			players: state.players.map((player) =>
				player.id === 0 ? { ...player, credits: 0 } : player,
			),
		};
		const drawn = drawAt(state, "solar-flare");
		const debt = resolveCard({
			...drawn,
			players: drawn.players.map((player) =>
				player.id === 0 ? { ...player, credits: 0 } : player,
			),
		});
		if (debt.phase.status !== "liquidation") throw new Error("Expected card liquidation");
		expect(debt.phase).toMatchObject({
			debt: 100,
			continuation: { kind: "card", fee: -100, basis: 4 },
		});
		const mutated = sellUpgrade(debt, 1);
		expect(mutated.phase).toMatchObject({ mutated: true, debt: 100 });
		expect(() => assertGameState(mutated)).not.toThrow();
		const phase = mutated.phase;
		if (phase.status !== "liquidation") throw new Error("Expected card liquidation");
		const continuation = phase.continuation;
		if (continuation.kind !== "card") throw new Error("Expected card liquidation");
		expect(() =>
			assertGameState({
				...mutated,
				phase: {
					...phase,
					debt: 999,
					continuation: { ...continuation, fee: -999 },
				},
			}),
		).toThrow(/debt source or amount/);
		expect(() =>
			assertGameState({
				...mutated,
				phase: {
					...phase,
					debt: 75,
					continuation: { ...continuation, fee: -75, basis: 3 },
				},
			}),
		).toThrow(/debt source or amount/);
		const rewrittenSource = continuation.sourceAssets.map((asset) =>
			asset.spaceIndex === 1 ? { ...asset, tier: 0 as const } : asset,
		);
		expect(() =>
			assertGameState({
				...mutated,
				phase: {
					...phase,
					mutated: false,
					debt: 75,
					continuation: {
						...continuation,
						fee: -75,
						basis: 3,
						sourceAssets: rewrittenSource,
					},
				},
			}),
		).toThrow(/debt source or amount/);
		const coordinated = {
			...mutated,
			phase: {
				...phase,
				mutated: false,
				debt: 75,
				continuation: {
					...continuation,
					fee: -75,
					basis: 3,
					sourceAssets: rewrittenSource,
				},
			},
		};
		expect(() => assertGameState(withFreshHash(coordinated))).toThrow(/debt source or amount/);

		const tamperedContinuation: Record<string, unknown> = {
			...continuation,
			fee: -75,
			basis: 3,
			sourceAssets: rewrittenSource,
		};
		delete tamperedContinuation.originalFee;
		delete tamperedContinuation.originalSourceAssets;
		const bypass = {
			...mutated,
			phase: { ...phase, mutated: false, debt: 75, continuation: tamperedContinuation },
		} as unknown as GameState;
		expect(() => assertGameState(withFreshHash(bypass))).toThrow(/debt source or amount/);

		const rewrittenOriginals = {
			...mutated,
			phase: {
				...phase,
				mutated: false,
				debt: 75,
				continuation: {
					...continuation,
					fee: -75,
					originalFee: -75,
					basis: 3,
					sourceAssets: rewrittenSource,
					originalSourceAssets: rewrittenSource,
				},
			},
		};
		expect(() => assertGameState(withFreshHash(rewrittenOriginals))).toThrow(
			/debt source or amount/,
		);
		const rewrittenPhase = {
			...rewrittenOriginals,
			phase: {
				...rewrittenOriginals.phase,
				cardProvenance: { fee: -75, sourceAssets: rewrittenSource },
			},
		} as unknown as GameState;
		expect(() => assertGameState(withFreshHash(rewrittenPhase))).toThrow(/debt source or amount/);
	});

	it("preserves original per-Galaxy card debt after mortgage mutations", () => {
		let state = own(createGame(2), 3, 0);
		state = own(state, 10, 0);
		state = {
			...state,
			players: state.players.map((player) =>
				player.id === 0 ? { ...player, credits: 0 } : player,
			),
		};
		const drawn = drawAt(state, "gravity-well");
		const debt = resolveCard({
			...drawn,
			players: drawn.players.map((player) =>
				player.id === 0 ? { ...player, credits: 0 } : player,
			),
		});
		if (debt.phase.status !== "liquidation") throw new Error("Expected card liquidation");
		expect(debt.phase).toMatchObject({
			debt: 40,
			continuation: { kind: "card", fee: -40, basis: 2 },
		});
		const mutated = mortgageProperty(debt, 3);
		expect(mutated.phase).toMatchObject({ mutated: true, debt: 40 });
		expect(() => assertGameState(mutated)).not.toThrow();
		const phase = mutated.phase;
		if (phase.status !== "liquidation") throw new Error("Expected card liquidation");
		const continuation = phase.continuation;
		if (continuation.kind !== "card") throw new Error("Expected card liquidation");
		expect(() =>
			assertGameState({
				...mutated,
				phase: { ...phase, continuation: { ...continuation, basis: 1 } },
			}),
		).toThrow(/debt source or amount/);
		expect(() =>
			assertGameState({
				...mutated,
				phase: {
					...phase,
					debt: 20,
					continuation: { ...continuation, fee: -20, basis: 1 },
				},
			}),
		).toThrow(/debt source or amount/);
		expect(() =>
			assertGameState({
				...mutated,
				assets: mutated.assets.map((asset) =>
					asset.spaceIndex === 3 ? { ...asset, mortgaged: false } : asset,
				),
				phase: { ...phase, mutated: false },
			}),
		).toThrow(/debt source or amount/);
		const rewrittenSource = continuation.sourceAssets.map((asset) =>
			asset.spaceIndex === 3 ? { ...asset, mortgaged: true } : asset,
		);
		const coordinated = {
			...mutated,
			phase: {
				...phase,
				mutated: false,
				debt: 20,
				continuation: {
					...continuation,
					fee: -20,
					basis: 1,
					sourceAssets: rewrittenSource,
				},
			},
		};
		expect(() => assertGameState(withFreshHash(coordinated))).toThrow(/debt source or amount/);
	});
});
