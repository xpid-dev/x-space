/**
 * Debug / E2E state mutators (M7 extraction) — the six deterministic staging
 * hooks lifted out of game.svelte.ts to keep the store under the LOC ratchet
 * while making room for the M7 auction/trade dispatch. Pure GameState
 * transformers behind a tiny accessor interface: this module stays Svelte-free
 * (no runes, no DOM), and the store injects its `game` getter/setter.
 *
 * Every mutator is a view-layer E2E seam (docs/ENGINEERING.md §3): it never
 * logs, never phases, and never touches the engine's transition guards — the
 * test suite stages positions/credits/ownership directly, then drives the
 * real actions. The test-seam module exposes them unchanged.
 */
import type { CardDeck, CardId, GameState, HeldCardId } from "$lib/engine/types";

/** The store's `game` slot, injected so this module never imports Svelte. */
export interface DebugSeamAccess {
	getGame(): GameState | null;
	setGame(next: GameState): void;
}

/** The staged-mutation surface (mirrors the store's debug* actions 1:1). */
export interface DebugSeam {
	/** Forces a credit balance (never logs, never phases). */
	debugSetCredits(playerId: number, credits: number): void;
	/** Forces a ring position (tokens snap, no flight). */
	debugSetPosition(playerId: number, position: number): void;
	/** Forces a deck's draw pile (deterministic card draws). */
	debugSetDeck(deck: CardDeck, drawPile: readonly CardId[]): void;
	/** Forces a player's held keepable cards. */
	debugSetHeldCards(playerId: number, cards: readonly HeldCardId[]): void;
	/** Traps (or frees) a player on the Black Hole. */
	debugSetTrapped(playerId: number, trapped: boolean): void;
	/** Stages ownership of a space (null releases it). */
	debugSetOwner(
		index: number,
		ownerId: number | null,
		upgrades?: number,
		mortgaged?: boolean,
	): void;
}

/** Builds the debug seam over the store's injected `game` accessors. */
export function createDebugSeam(access: DebugSeamAccess): DebugSeam {
	return {
		debugSetCredits(playerId: number, credits: number): void {
			const game = access.getGame();
			if (!game) return;
			access.setGame({
				...game,
				players: game.players.map((p) => (p.id === playerId ? { ...p, credits } : p)),
			});
		},
		debugSetPosition(playerId: number, position: number): void {
			const game = access.getGame();
			if (!game) return;
			access.setGame({
				...game,
				players: game.players.map((p) => (p.id === playerId ? { ...p, position } : p)),
			});
		},
		debugSetDeck(deck: CardDeck, drawPile: readonly CardId[]): void {
			const game = access.getGame();
			if (!game) return;
			access.setGame({
				...game,
				decks: { ...game.decks, [deck]: { drawPile: [...drawPile], discardPile: [] } },
			});
		},
		debugSetHeldCards(playerId: number, cards: readonly HeldCardId[]): void {
			const game = access.getGame();
			if (!game) return;
			access.setGame({
				...game,
				players: game.players.map((p) => (p.id === playerId ? { ...p, heldCards: [...cards] } : p)),
			});
		},
		debugSetTrapped(playerId: number, trapped: boolean): void {
			const game = access.getGame();
			if (!game) return;
			access.setGame({
				...game,
				players: game.players.map((p) =>
					p.id === playerId
						? {
								...p,
								position: trapped ? 14 : p.position,
								inBlackHole: trapped,
								blackHoleTurns: 0,
							}
						: p,
				),
			});
		},
		debugSetOwner(index: number, ownerId: number | null, upgrades = 0, mortgaged = false): void {
			const game = access.getGame();
			if (!game) return;
			const owners = { ...game.owners };
			const upgradesMap = { ...game.upgrades };
			const mortgagedMap = { ...game.mortgaged };
			if (ownerId === null) {
				delete owners[index];
				delete upgradesMap[index];
				delete mortgagedMap[index];
			} else {
				owners[index] = ownerId;
				if (upgrades > 0) upgradesMap[index] = upgrades;
				else delete upgradesMap[index];
				if (mortgaged) mortgagedMap[index] = true;
				else delete mortgagedMap[index];
			}
			access.setGame({ ...game, owners, upgrades: upgradesMap, mortgaged: mortgagedMap });
		},
	};
}
