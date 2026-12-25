import { activeActorId } from "$lib/engine/actor";
import type { GameState } from "$lib/engine/types";
import { isAiTurnLocked } from "$lib/stores/actionGuard";
import { type AiSpeed, effectiveAiSpeed } from "$lib/stores/aiPrefs";
import { aiPrefs, aiTurn } from "$lib/stores/aiTurn.svelte";
import { gameStore } from "$lib/stores/game.svelte";
import { graphicsStore } from "$lib/stores/graphics.svelte";

/**
 * Installs the narrow client-side E2E seam. Tests queue deterministic dice
 * instead of monkey-patching Math.random. Safe to call only in the browser.
 */
export function installTestHook(): () => void {
	if (typeof window === "undefined") {
		return () => {};
	}
	window.__xSpaceTest = {
		forceDice(rolls) {
			gameStore.forceDice(rolls);
		},
		clearDice() {
			gameStore.clearDice();
		},
		loadState(state: GameState) {
			gameStore.loadState(state);
		},
		getAiState() {
			const state = gameStore.state;
			const activeId = state ? activeActorId(state) : null;
			const active = state && activeId !== null ? state.players[activeId] : null;
			return {
				activeActorId: activeId,
				activeController: active?.controller ?? null,
				activeProfile: active?.aiProfile ?? null,
				locked: isAiTurnLocked(state),
				busy: aiTurn.busy,
				pending: aiTurn.pending,
				pendingPhase: aiTurn.pendingPhase,
				storedSpeed: aiPrefs.speed,
				effectiveSpeed: effectiveAiSpeed(aiPrefs.speed, graphicsStore.reducedMotion),
			};
		},
		setAiSpeed(speed: AiSpeed) {
			aiPrefs.setSpeed(speed);
		},
		cancelAi() {
			aiTurn.cancel();
		},
	};
	return () => {
		delete window.__xSpaceTest;
	};
}
