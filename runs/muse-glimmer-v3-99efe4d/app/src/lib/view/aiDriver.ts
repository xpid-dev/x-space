/**
 * One-step AI driver: translates a `chooseAiAction` decision into the
 * page's existing human handlers (which already call the engine, play
 * sound, and narrate the log). The page's `$effect` schedules this via
 * `AiTurnController`; each call resolves exactly one pending state, so
 * liquidation retries are bounded by asset count and every decision is
 * re-asked against fresh state. A no-progress guard forces `endTurn`
 * if a decision fails to change the game (engine rejection), and
 * bankruptcy is never followed by an `endTurn` (REV-6: the engine
 * already advanced the turn).
 */

import { type AiContext, chooseAiAction } from "$lib/engine/ai";
import type { CardDefinition } from "$lib/engine/cards";
import { turnLimitWinner, winnerId } from "$lib/engine/economy";
import type { GameState, LandingInfo } from "$lib/engine/types";
import type { PendingDebt } from "$lib/stores/persistence";

export interface AiDriverHost {
	getGame: () => GameState | null;
	getPendingAction: () => Exclude<LandingInfo, { kind: "none" } | { kind: "rent" }> | null;
	getPendingDebt: () => PendingDebt | null;
	getPendingCard: () => CardDefinition | null;
	setPendingAction: (
		action: Exclude<LandingInfo, { kind: "none" } | { kind: "rent" }> | null,
	) => void;
	setPendingCard: (card: CardDefinition | null) => void;
	/** Borderline tie-break RNG (injected; the page uses Math.random). */
	rng: () => number;
	roll: (fromAi: boolean) => void;
	endTurn: (fromAi: boolean) => void;
	payFuel: (fromAi: boolean) => void;
	buy: () => void;
	build: () => void;
	takeover: () => void;
	payDebt: () => void;
	liquidate: (action: "sell" | "mortgage", spaceIndex: number) => void;
	bankrupt: () => void;
	/** Open the Orbital Auction for a buy offer the AI passed on. */
	startAuction?: () => void;
}

export function isAiTurn(game: GameState | null, screen: string): boolean {
	if (!game || screen !== "board") return false;
	if (winnerId(game) !== null || turnLimitWinner(game) !== null) return false;
	return game.players[game.currentPlayerIndex]?.controller === "ai";
}

export function stepAiTurn(host: AiDriverHost): void {
	const game = host.getGame();
	if (!game || !isAiTurn(game, "board")) return;
	const active = game.players[game.currentPlayerIndex];
	if (!active || active.bankrupt) return;

	let context: AiContext;
	const debt = host.getPendingDebt();
	const action = host.getPendingAction();
	if (debt) {
		context = {
			kind: "debt",
			spaceIndex: debt.spaceIndex,
			ownerId: debt.ownerId,
			amount: debt.amount,
		};
	} else if (action) {
		context = { kind: "landing", landing: action };
	} else if (host.getPendingCard()) {
		context = { kind: "card" };
	} else if (active.inBlackHole && game.dice === null) {
		context = { kind: "trapped" };
	} else if (game.dice === null) {
		host.roll(true);
		return;
	} else {
		host.endTurn(true);
		return;
	}

	const before = game;
	const decision = chooseAiAction(game, context, host.rng);
	switch (decision.kind) {
		case "buy":
			host.buy();
			break;
		case "build":
			host.build();
			break;
		case "takeover":
			host.takeover();
			break;
		case "pass":
			if (context.kind === "landing" && context.landing.kind === "buy" && host.startAuction) {
				host.startAuction();
			} else {
				host.setPendingAction(null);
			}
			break;
		case "skip-upgrade":
			host.setPendingAction(null);
			break;
		case "pay-debt":
			host.payDebt();
			break;
		case "liquidate":
			host.liquidate(decision.action, decision.spaceIndex);
			break;
		case "bankrupt":
			host.bankrupt();
			break;
		case "dismiss-card":
			host.setPendingCard(null);
			break;
		case "pay-fuel":
			host.payFuel(true);
			break;
		case "roll":
			host.roll(true);
			break;
		case "end-turn":
			host.endTurn(true);
			break;
	}
	// No-progress guard: a rejected decision (e.g. engine validation)
	// must not spin the controller forever.
	if (host.getGame() === before && decision.kind !== "bankrupt") {
		host.endTurn(true);
	}
}
