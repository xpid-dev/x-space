import { type Episode, getRecordedEpisode } from "$lib/components/board/choreography";
import type { CardDeck, CardId, DiceRoll, GameState, TradeOffer } from "$lib/engine/game";
import { type AiSpeedId, aiTurn } from "$lib/stores/ai.svelte";
import { game } from "$lib/stores/game.svelte";
import {
	seamSetCredits,
	seamSetOwnership,
	seamSetPosition,
	seamSetRound,
} from "$lib/stores/game-seams";
import { graphics } from "$lib/stores/graphics.svelte";
import type { GraphicsMode } from "$lib/stores/persistence";
import type { OwnershipPatch } from "$lib/stores/test-hooks";

/**
 * Narrow, typed E2E determinism seam — installed only when the app loads with
 * `?test=1`. Never monkey-patch Math.random: tests enqueue exact dice rolls and
 * assert settled state through this hook.
 */
export interface XSpaceTestSeam {
	getState(): GameState | null;
	getScreen(): string;
	setNextDice(rolls: readonly DiceRoll[]): void;
	clearDiceQueue(): void;
	/** Test-only: force upcoming card draws for one deck (consumed top-first). */
	setNextCardDraws(deck: CardDeck, cardIds: readonly CardId[]): void;
	/** Test-only: set the round counter (Turn Limit E2E). */
	setRound(round: number): void;
	/** Deterministic setup hooks (test-only): force credits/position before a roll. */
	setCredits(playerId: string, credits: number): void;
	setPosition(playerId: string, pos: number): void;
	/** Deterministic setup hook (test-only): grant ownership records without playing a turn. */
	setOwnership(playerId: string, spaces: readonly OwnershipPatch[]): void;
	/** Effective graphics mode (reduced motion always resolves to "classic"). */
	getGraphicsMode(): GraphicsMode;
	/** Backdrop diagnostics: live rAF loops + visibility pause (teardown assertions). */
	getGraphicsDiagnostics(): { loops: number; paused: boolean };
	/** Most recent movement-choreography episode planned by the view layer. */
	getLastEpisode(): Episode | null;
	/** Persisted AI pacing preference (M6). */
	getAiSpeed(): AiSpeedId;
	/** AI turn driver diagnostics: driven seat, engagement, pending step, step delay. */
	getAiDiagnostics(): { seatId: string | null; busy: boolean; pending: boolean; stepMs: number };
	/** The pending Direct Asset Trading offer awaiting a response (M7), or null. */
	getPendingTrade(): TradeOffer | null;
}

declare global {
	interface Window {
		__xspace?: XSpaceTestSeam;
	}
}

export function isTestMode(): boolean {
	return new URLSearchParams(window.location.search).get("test") === "1";
}

/** Registers window.__xspace; returns the cleanup function for $effect. */
export function installTestSeam(): () => void {
	const seam: XSpaceTestSeam = {
		getState: () => game.state,
		getScreen: () => game.screen,
		setNextDice: (rolls) => game.queueDice(rolls),
		clearDiceQueue: () => {
			game.diceQueue = [];
		},
		setNextCardDraws: (deck, cardIds) => game.queueCardDraws(deck, cardIds),
		setRound: (round) => seamSetRound(round),
		setCredits: (playerId, credits) => seamSetCredits(playerId, credits),
		setPosition: (playerId, pos) => seamSetPosition(playerId, pos),
		setOwnership: (playerId, spaces) => seamSetOwnership(playerId, spaces),
		getGraphicsMode: () => graphics.effectiveMode,
		getGraphicsDiagnostics: () => ({ loops: graphics.loops, paused: graphics.paused }),
		getLastEpisode: () => getRecordedEpisode(),
		getAiSpeed: () => aiTurn.speed,
		getAiDiagnostics: () => ({
			seatId: aiTurn.activeSeatId,
			busy: aiTurn.busy,
			pending: aiTurn.pendingStep,
			stepMs: aiTurn.stepDelayMs,
		}),
		getPendingTrade: () => game.trade,
	};
	window.__xspace = seam;
	return () => {
		delete window.__xspace;
	};
}
