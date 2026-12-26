/**
 * AI turn session: wires the scheduling `$effect` to the page's reactive
 * state and owns the single `AiTurnController` timer. `attach` must be
 * called during component setup so the effect is owned by the component;
 * the effect reads only game/busy/aiSpeed/reducedMotion/screen, so it
 * never re-fires on log churn, and `schedule` replaces any pending
 * timer instead of stacking.
 */

import type { GameState } from "$lib/engine/types";
import { type AiDriverHost, isAiTurn, stepAiTurn } from "./aiDriver";
import { type AiSpeed, delayForSpeed } from "./aiSpeed";
import { AiTurnController } from "./aiTurn.svelte";

export interface AiSessionGetters {
	screen: () => string;
	busy: () => boolean;
	aiSpeed: () => AiSpeed;
	reducedMotion: () => boolean;
	game: () => GameState | null;
	/** True while an auction/trade is pending (AI bidder pump owns it). */
	marketBlocked?: () => boolean;
}

export class AiSession {
	private controller = new AiTurnController();

	constructor(private host: AiDriverHost) {}

	attach(getters: AiSessionGetters): void {
		$effect(() => {
			if (
				isAiTurn(getters.game(), getters.screen()) &&
				!getters.busy() &&
				!(getters.marketBlocked?.() ?? false)
			) {
				this.controller.schedule(delayForSpeed(getters.aiSpeed(), getters.reducedMotion()), () =>
					stepAiTurn(this.host),
				);
			} else {
				this.controller.cancel();
			}
		});
	}

	cancel(): void {
		this.controller.cancel();
	}

	destroy(): void {
		this.controller.destroy();
	}
}
