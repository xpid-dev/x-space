import { describe, expect, it } from "vitest";
import { parseGameState, parseSave } from "$lib/stores/persistence";
import { resolveCard } from "./card-actions";
import { drawAt, own } from "./card-test-utils";
import { liquidationIntegrityHash } from "./debt";
import { createGame, mortgageProperty, sellUpgrade } from "./game";
import type { GameState } from "./types";
import { assertGameState } from "./validation";

function cardDebt(mutate = true): GameState {
	let state = createGame(2);
	for (const spaceIndex of [1, 5, 8, 9]) state = own(state, spaceIndex, 0, 1);
	state = {
		...state,
		players: state.players.map((player) => (player.id === 0 ? { ...player, credits: 0 } : player)),
	};
	const drawn = drawAt(state, "solar-flare");
	const debt = resolveCard({
		...drawn,
		players: drawn.players.map((player) => (player.id === 0 ? { ...player, credits: 0 } : player)),
	});
	if (debt.phase.status !== "liquidation") throw new Error("Expected card liquidation");
	return mutate ? sellUpgrade(debt, 1) : debt;
}

function rehash(state: GameState): GameState {
	if (state.phase.status !== "liquidation" || state.phase.continuation.kind !== "card") {
		throw new Error("Expected card liquidation");
	}
	return {
		...state,
		phase: {
			...state.phase,
			continuation: {
				...state.phase.continuation,
				provenanceHash: liquidationIntegrityHash(state),
			},
		},
	};
}

function coordinatedRewrite(state: GameState): GameState {
	if (state.phase.status !== "liquidation" || state.phase.continuation.kind !== "card") {
		throw new Error("Expected card liquidation");
	}
	const continuation = state.phase.continuation;
	const provenance = state.cardDebtProvenance;
	if (!provenance?.mutations) throw new Error("Expected mutation history");
	const sourceAssets = continuation.sourceAssets.map((asset) =>
		asset.spaceIndex === 1 ? { ...asset, tier: 0 as const } : asset,
	);
	const rewritten: GameState = {
		...state,
		assets: state.assets.map((asset) =>
			asset.spaceIndex === 1 ? { ...asset, tier: 0 as const } : asset,
		),
		cardDebtProvenance: { ...provenance, fee: -75, sourceAssets },
		phase: {
			...state.phase,
			mutated: false,
			debt: 75,
			continuation: {
				...continuation,
				fee: -75,
				basis: 3,
				sourceAssets,
				originalFee: -75,
				originalSourceAssets: sourceAssets,
			},
		},
	};
	return rehash(rewritten);
}

function legacyEnvelope(state: GameState): { schemaVersion: 1; state: GameState } {
	if (state.phase.status !== "liquidation") throw new Error("Expected card liquidation");
	const phase = state.phase;
	if (phase.continuation.kind !== "card") throw new Error("Expected card liquidation");
	const continuation = phase.continuation;
	const provenance = state.cardDebtProvenance;
	if (!provenance) throw new Error("Expected card provenance");
	const withoutHistory: GameState = {
		...state,
		cardDebtProvenance: { fee: provenance.fee, sourceAssets: provenance.sourceAssets },
		phase: {
			...phase,
			continuation: { ...continuation, provenanceHash: undefined },
		},
	};
	return {
		schemaVersion: 1,
		state: {
			...withoutHistory,
			phase: {
				...phase,
				continuation: {
					...continuation,
					provenanceHash: liquidationIntegrityHash(withoutHistory),
				},
			},
		},
	};
}

function legacyMissingOwnedEnvelope(
	state: GameState,
	schemaVersion: 1 | 2,
): { schemaVersion: 1 | 2; state: GameState } {
	const legacy = legacyOwnedEnvelope(state);
	const provenance = legacy.state.cardDebtProvenance;
	const phase = legacy.state.phase;
	if (!provenance || phase.status !== "liquidation" || phase.continuation.kind !== "card") {
		throw new Error("Expected legacy card liquidation");
	}
	const player = state.players[state.currentPlayerIndex];
	const omitted = state.assets.find((asset) => asset.ownerId === player?.id);
	if (!omitted) throw new Error("Expected a debtor-owned asset");
	const sourceAssets = provenance.sourceAssets.filter(
		(asset) => asset.spaceIndex !== omitted.spaceIndex,
	);
	const rewritten: GameState = {
		...legacy.state,
		cardDebtProvenance: { ...provenance, sourceAssets },
		phase: {
			...phase,
			continuation: {
				...phase.continuation,
				sourceAssets,
				originalSourceAssets: sourceAssets,
			},
		},
	};
	return { schemaVersion, state: rehash(rewritten) };
}

function legacyOwnedEnvelope(state: GameState): { schemaVersion: 1; state: GameState } {
	if (state.phase.status !== "liquidation") throw new Error("Expected card liquidation");
	const phase = state.phase;
	if (phase.continuation.kind !== "card") throw new Error("Expected card liquidation");
	const continuation = phase.continuation;
	const provenance = state.cardDebtProvenance;
	if (!provenance) throw new Error("Expected card provenance");
	const player = state.players[state.currentPlayerIndex];
	const sourceAssets = provenance.sourceAssets.filter((asset) => asset.ownerId === player?.id);
	const legacy: GameState = {
		...state,
		cardDebtProvenance: { ...provenance, sourceAssets },
		phase: {
			...phase,
			continuation: {
				...continuation,
				sourceAssets,
				originalSourceAssets: sourceAssets,
				provenanceHash: "",
			},
		},
	};
	return {
		schemaVersion: 1,
		state: {
			...legacy,
			phase: {
				...phase,
				continuation: {
					...continuation,
					sourceAssets,
					originalSourceAssets: sourceAssets,
					provenanceHash: liquidationIntegrityHash(legacy),
				},
			},
		},
	};
}

describe("carried engine review regressions", () => {
	it("replays repeated liquidation mutations and rejects a missing action", () => {
		const sold = cardDebt();
		const mortgaged = mortgageProperty(sold, 1);
		const soldAgain = sellUpgrade(mortgaged, 5);
		expect(() => assertGameState(soldAgain)).not.toThrow();
		const phase = soldAgain.phase;
		if (phase.status !== "liquidation" || phase.continuation.kind !== "card") {
			throw new Error("Expected card liquidation");
		}
		expect(soldAgain.cardDebtProvenance?.mutations).toHaveLength(3);
		expect(() => parseGameState(JSON.parse(JSON.stringify(soldAgain)) as unknown)).not.toThrow();
		const provenance = soldAgain.cardDebtProvenance;
		if (!provenance?.mutations) throw new Error("Expected mutation history");
		const tampered = rehash({
			...soldAgain,
			cardDebtProvenance: { ...provenance, mutations: provenance.mutations.slice(0, -1) },
		});
		expect(() => assertGameState(tampered)).toThrow(/debt source or amount/);
		expect(() => parseGameState(tampered)).toThrow(/debt source or amount/);
	});

	it("migrates legacy card debt history without accepting missing current history", () => {
		for (const state of [cardDebt(false), cardDebt()]) {
			const legacy = legacyEnvelope(state);
			const migrated = parseSave(legacy);
			expect(migrated.schemaVersion).toBe(3);
			expect(migrated.state.cardDebtProvenance?.mutations).toEqual(
				state.cardDebtProvenance?.mutations ?? [],
			);
			expect(() => assertGameState(migrated.state)).not.toThrow();
			expect(() => parseSave({ schemaVersion: 2, state: legacy.state })).toThrow();
		}
	});

	it("migrates mutated legacy saves with owned-only provenance", () => {
		const state = cardDebt();
		const migrated = parseSave(legacyOwnedEnvelope(state));
		expect(migrated.state.cardDebtProvenance?.sourceAssets).toHaveLength(
			migrated.state.assets.length,
		);
		expect(migrated.state.cardDebtProvenance?.mutations).toEqual(
			state.cardDebtProvenance?.mutations,
		);
		expect(() => assertGameState(migrated.state)).not.toThrow();
		const legacyV2 = parseSave({
			schemaVersion: 2,
			state: legacyOwnedEnvelope(state).state,
		});
		expect(legacyV2.schemaVersion).toBe(3);
		expect(legacyV2.state.cardDebtProvenance?.mutations).toEqual(
			state.cardDebtProvenance?.mutations,
		);
		expect(() =>
			parseSave({ schemaVersion: 3, state: legacyOwnedEnvelope(state).state }),
		).toThrow();
	});

	it("rejects rehashed legacy debt saves that omit a debtor-owned asset", () => {
		for (const schemaVersion of [1, 2] as const) {
			const legacy = legacyMissingOwnedEnvelope(cardDebt(false), schemaVersion);
			expect(() => parseSave(legacy)).toThrow(/debt source or amount/);
		}
	});

	it("rejects coordinated card debt provenance rewrites through validation and parsing", () => {
		const rewritten = coordinatedRewrite(cardDebt());
		expect(() => assertGameState(rewritten)).toThrow(/debt source or amount/);
		expect(() => parseGameState(rewritten)).toThrow(/debt source or amount/);
	});

	it("rejects removing a source asset from every provenance copy", () => {
		let state = own(createGame(2), 1, 0, 1);
		state = {
			...state,
			players: state.players.map((player) =>
				player.id === 0 ? { ...player, credits: 0 } : player,
			),
		};
		const drawn = drawAt(state, "asteroid-field");
		const debt = resolveCard({
			...drawn,
			players: drawn.players.map((player) =>
				player.id === 0 ? { ...player, credits: 0 } : player,
			),
		});
		if (debt.phase.status !== "liquidation" || debt.phase.continuation.kind !== "card") {
			throw new Error("Expected fixed-credit card liquidation");
		}
		const continuation = debt.phase.continuation;
		const provenance = debt.cardDebtProvenance;
		if (!provenance) throw new Error("Expected card provenance");
		const sourceAssets = continuation.sourceAssets.filter((asset) => asset.spaceIndex !== 1);
		const rewritten: GameState = {
			...debt,
			assets: debt.assets.map((asset) =>
				asset.spaceIndex === 1 ? { ...asset, ownerId: null, tier: 0, mortgaged: false } : asset,
			),
			cardDebtProvenance: { ...provenance, sourceAssets },
			phase: {
				...debt.phase,
				continuation: {
					...continuation,
					sourceAssets,
					originalSourceAssets: sourceAssets,
				},
			},
		};
		const rehashed = rehash(rewritten);
		expect(() => assertGameState(rehashed)).toThrow(/debt source or amount/);
		expect(() => parseGameState(rehashed)).toThrow(/debt source or amount/);
	});
});
