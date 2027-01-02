/**
 * Typed E2E/test seam (`window.__xspace`, shipped unconditionally in the
 * static bundle — rfc-review #2). Split from game.svelte.ts to keep both
 * modules under the ratchet's per-file budget. All hooks mutate the live
 * store state through the same persistence path as normal actions; the
 * engine itself is never touched (deterministic seeding happens here).
 */
import { isCardId } from "$lib/engine/cards-catalog";
import type { CardDeck, DiceRoll, GameState, Holding } from "$lib/engine/types";
import { saveGame } from "./persistence";
import { state } from "./store-state.svelte";

/**
 * Typed E2E/test seam contract. Shipped unconditionally in the static
 * bundle (build-time env gating would silently drop it from the
 * `vite preview` build the Playwright suite tests — rfc-review #2).
 */
export interface XSpaceSeam {
	/** Queue deterministic dice rolls consumed by subsequent ROLL actions. */
	seedRolls(rolls: ReadonlyArray<readonly [number, number]>): void;
	/** Test/setup hook: place a player at a ring index (view syncs too). */
	setPosition(playerId: number, pos: number): void;
	/** Test/setup hook: set a player's credit reserve. */
	setCredits(playerId: number, credits: number): void;
	/** Test/setup hook: claim (or release with null) a tile for a player. */
	setOwnership(playerId: number, tile: number, holding: Holding | null): void;
	/** Test/setup hook: seed a deck's draw pile (known card ids only). */
	seedCards(deck: CardDeck, ids: readonly string[]): void;
	/** Test/setup hook: grant kept Escape Thrusters cards. */
	setThrusters(playerId: number, count: number): void;
	getState(): GameState | null;
	isBusy(): boolean;
}

/** Deterministic dice queue consumed by the store's nextRoll(). */
export const rollQueue: { rolls: DiceRoll[] } = { rolls: [] };

function persist(): void {
	if (state.game) saveGame(state.game);
}

export function registerTestSeam(): void {
	if (typeof window === "undefined") return;
	window.__xspace = {
		seedRolls(rolls) {
			rollQueue.rolls = rolls.map(([d1, d2]) => ({ d1, d2 }));
		},
		setPosition(playerId, pos) {
			const game = state.game;
			if (!game || !Number.isInteger(pos) || pos < 0 || pos > 27) return;
			const player = game.players.find((p) => p.id === playerId);
			if (!player) return;
			player.pos = pos;
			state.displayPos[playerId] = pos;
			persist();
		},
		setCredits(playerId, credits) {
			const game = state.game;
			if (!game || !Number.isFinite(credits) || credits < 0) return;
			const player = game.players.find((p) => p.id === playerId);
			if (!player) return;
			player.credits = credits;
			persist();
		},
		setOwnership(playerId, tile, holding) {
			const game = state.game;
			if (!game || !Number.isInteger(tile) || tile < 0 || tile > 27) return;
			const player = game.players.find((p) => p.id === playerId);
			if (!player) return;
			const ownership = { ...game.ownership };
			if (holding === null) {
				delete ownership[tile];
			} else {
				ownership[tile] = { ...holding, ownerId: playerId };
			}
			state.game = { ...game, ownership };
			persist();
		},
		seedCards(deck, ids) {
			const game = state.game;
			const knownDecks: readonly CardDeck[] = ["anomaly", "transmission"];
			if (!game || !knownDecks.includes(deck)) return;
			const known = ids.filter((id) => isCardId(id));
			if (known.length !== ids.length) return; // Foreign ids: refuse the whole seed.
			state.game = {
				...game,
				decks: { ...game.decks, [deck]: { draw: [...known], discard: [] } },
			};
			persist();
		},
		setThrusters(playerId, count) {
			const game = state.game;
			if (!game || !Number.isInteger(count) || count < 0 || count > 9) return;
			const player = game.players.find((p) => p.id === playerId);
			if (!player) return;
			player.escapeThrusters = count;
			persist();
		},
		getState() {
			return state.game;
		},
		isBusy() {
			return state.busy;
		},
	};
}
