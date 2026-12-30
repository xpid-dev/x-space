/**
 * AI action → engine transition mapping (M6/M7).
 *
 * The view-layer controller decides via the pure engine (ai.ts); this module maps
 * every decided `AiAction` onto the GameStore's *unguarded* transition paths. Kept
 * out of game.svelte.ts so the store stays a thin reactive shell (LOC ratchet) and
 * the action vocabulary has one exhaustive home — a new AiAction kind that is not
 * mapped here fails the build, never silently no-ops at runtime.
 */

import type { SfxName } from "$lib/audio/sfx";
import type { AiAction } from "$lib/engine/ai";
import {
	acceptTakeover,
	auctionBid,
	auctionDrop,
	buildUpgrade,
	buyProperty,
	declareBankruptcy,
	declinePrompt,
	declineTakeover,
	mortgageProperty,
	payDebt,
	resolveCard,
	sellUpgrade,
} from "$lib/engine/game";
import type { GameState } from "$lib/engine/types";

/** Narrow transition surface the GameStore exposes to the AI bridge. */
export interface AiTransitionHost {
	/** Unguarded roll (phase-guarded by the store, not by aiActive). */
	roll(): void;
	/** Unguarded turn advance. */
	endTurn(): void;
	/** Unguarded decision transition (the controller owns the aiActive guard). */
	transition(run: (state: GameState) => GameState, sfx?: SfxName): void;
}

/** Execute one decided action. Exhaustive over AiAction — svelte-check fails the
 * build if a new kind is added without a mapping here. */
export function executeAiAction(host: AiTransitionHost, action: AiAction): void {
	switch (action.kind) {
		case "roll":
			host.roll();
			break;
		case "end-turn":
			host.endTurn();
			break;
		case "buy":
			host.transition((state) => buyProperty(state), "credit");
			break;
		case "pass":
			host.transition((state) => declinePrompt(state));
			break;
		case "build":
			host.transition((state) => buildUpgrade(state), "build");
			break;
		case "resolve-card":
			host.transition((state) => resolveCard(state));
			break;
		case "accept-takeover":
			host.transition((state) => acceptTakeover(state), "credit");
			break;
		case "decline-takeover":
			host.transition((state) => declineTakeover(state));
			break;
		case "pay-debt":
			host.transition((state) => payDebt(state));
			break;
		case "declare-bankruptcy":
			host.transition((state) => declareBankruptcy(state));
			break;
		case "sell-upgrade":
			host.transition((state) => sellUpgrade(state, action.spaceIndex));
			break;
		case "mortgage":
			host.transition((state) => mortgageProperty(state, action.spaceIndex));
			break;
		case "auction-bid":
			// The acting bidder is any solvent seat — the engine re-validates toActId.
			host.transition((state) => auctionBid(state, state.auction?.toActId ?? -1, action.amount));
			break;
		case "auction-drop":
			host.transition((state) => auctionDrop(state, state.auction?.toActId ?? -1));
			break;
	}
}
