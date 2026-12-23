/**
 * Narrow typed seam for deterministic E2E testing (docs/ENGINEERING.md §3).
 *
 * Installed in the view layer only — the engine never sees `window`. The hook
 * is part of the production bundle so Playwright can drive deterministic dice
 * against the built preview; it consumes queued rolls and never patches
 * Math.random globally.
 */

import { type AnimationStats, readAnimationStats } from "$lib/components/board/animation-stats";
import type {
	AuctionState,
	CardDeck,
	CardId,
	DiceRoll,
	GameState,
	HeldCardId,
	TradeOffer,
} from "$lib/engine/types";
import { aiController } from "$lib/stores/ai-controller.svelte";
import type { AiSpeed } from "$lib/stores/persistence";
import { type DialogKind, gameStore } from "./game.svelte";
import type { GraphicsMode } from "./graphics";
import { graphicsStore } from "./graphics.svelte";

export type { DialogKind };

/** Everything the E2E suite needs to know about the graphics surface (M5). */
export interface GraphicsModeInfo {
	/** The mode the renderer is using RIGHT NOW (RM forces classic). */
	readonly mode: GraphicsMode;
	/** The user's persisted preference, or null (capability default applies). */
	readonly preference: GraphicsMode | null;
	/** The boot-time capability default for this browser. */
	readonly detectedDefault: GraphicsMode;
	/** Live reduced-motion state. */
	readonly reducedMotion: boolean;
}

export interface SpaceMonopolyTestHook {
	/** Queues the dice for the next roll (consumed on use, one-shot). */
	setDice(roll: DiceRoll): void;
	/** The current settled game state, or null while on the setup screen. */
	getState(): GameState | null;
	/** Forces a player's credit balance (deterministic E2E staging). */
	setCredits(playerId: number, credits: number): void;
	/** Forces a player's ring position; tokens snap, no flight (E2E staging). */
	setPosition(playerId: number, position: number): void;
	/** Forces a deck's draw pile (deterministic card draws; discard cleared). */
	setDeck(deck: CardDeck, drawPile: readonly CardId[]): void;
	/** Forces a player's held keepable cards (E2E staging). */
	setHeldCards(playerId: number, cards: readonly HeldCardId[]): void;
	/** Traps (or frees) a player on the Black Hole (E2E staging). */
	setTrapped(playerId: number, trapped: boolean): void;
	/** Stages ownership of a space; null releases it (E2E staging). */
	setOwner(index: number, ownerId: number | null, upgrades?: number, mortgaged?: boolean): void;
	/**
	 * Returns to the Setup screen mid-match (M6 E2E staging): proves a New
	 * Game / reset during an AI turn cancels the pending beat cleanly.
	 */
	resetToSetup(): void;
	/** The dialog currently owning the turn, or null (settled state, no timing). */
	getDialog(): DialogKind | null;
	/** M7: the live Orbital Auction state, or null (no gavel raised). */
	getAuction(): AuctionState | null;
	/** M7: the pending trade offer (envelope state), or null. */
	getTrade(): TradeOffer | null;
	/**
	 * The AI turn surface (M6): `active` is true while an AI Pilot owns the
	 * turn (controls locked); `speed` is the persisted pacing preference.
	 */
	getAi(): { active: boolean; speed: AiSpeed };
	/** Chooses + persists the AI pacing preference (M6 E2E seam). */
	setAiSpeed(speed: AiSpeed): void;
	/** The graphics mode surface (M5): effective mode, preference, RM state. */
	getGraphicsMode(): GraphicsModeInfo;
	/**
	 * Live instrumentation for the enhanced-graphics animation surface (M5):
	 * `rafLive` is 1 while the backdrop loop runs and 0 in Classic/RM;
	 * `rafStarts === rafCancels` whenever `rafLive` is 0 (no orphaned loops);
	 * `waapiLive` returns to 0 after effects finish or the layer unmounts.
	 */
	getAnimationStats(): AnimationStats;
}

declare global {
	interface Window {
		__spaceMonopoly?: SpaceMonopolyTestHook;
	}
}

export function installTestSeam(): void {
	if (typeof window === "undefined") return;
	window.__spaceMonopoly = {
		setDice: (roll: DiceRoll) => gameStore.setInjectedRoll(roll),
		getState: () => gameStore.game,
		setCredits: (playerId: number, credits: number) => gameStore.debugSetCredits(playerId, credits),
		setPosition: (playerId: number, position: number) =>
			gameStore.debugSetPosition(playerId, position),
		setDeck: (deck: CardDeck, drawPile: readonly CardId[]) =>
			gameStore.debugSetDeck(deck, drawPile),
		setHeldCards: (playerId: number, cards: readonly HeldCardId[]) =>
			gameStore.debugSetHeldCards(playerId, cards),
		setTrapped: (playerId: number, trapped: boolean) =>
			gameStore.debugSetTrapped(playerId, trapped),
		setOwner: (index: number, ownerId: number | null, upgrades?: number, mortgaged?: boolean) =>
			gameStore.debugSetOwner(index, ownerId, upgrades, mortgaged),
		resetToSetup: () => gameStore.resetToSetup(),
		getDialog: () => gameStore.dialog,
		getAuction: () => gameStore.game?.auction ?? null,
		getTrade: () => gameStore.pendingTrade,
		getAi: () => ({ active: aiController.aiActive, speed: aiController.speed }),
		setAiSpeed: (speed) => aiController.setSpeed(speed),
		getGraphicsMode: () => ({
			mode: graphicsStore.mode,
			preference: graphicsStore.preference,
			detectedDefault: graphicsStore.detectedDefault,
			reducedMotion: graphicsStore.reducedMotion,
		}),
		getAnimationStats: () => readAnimationStats(),
	};
}
