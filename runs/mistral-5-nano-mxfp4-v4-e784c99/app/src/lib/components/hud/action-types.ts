import { decisionPlayer } from "$lib/engine/turn";
import type { AiAction, GameState, Resolution, ResolutionAction } from "$lib/engine/types";

export type ActionRequest = ResolutionAction | { type: "reset" };

/** A retained dialog may acknowledge only its own decision seat. */
export function canAcknowledgeDecision(
	game: GameState,
	resolution: Resolution,
	playerId: number,
): boolean {
	if (game.resolution !== resolution) return false;
	if (resolution.kind !== "auction" && resolution.kind !== "trade") return false;
	return decisionPlayer(game).id === playerId;
}

function matchesResolution(resolution: Resolution, action: AiAction): boolean {
	switch (resolution.kind) {
		case "purchase":
			return action.type === "purchase" || action.type === "pass";
		case "upgrade":
			return (
				action.type === "upgrade" ||
				action.type === "skip" ||
				((action.type === "mortgage" || action.type === "refinance") &&
					action.space === resolution.space)
			);
		case "manage":
			return (
				action.type === "skip" ||
				((action.type === "mortgage" || action.type === "refinance") &&
					action.space === resolution.space)
			);
		case "liquidation":
			if (action.type === "thruster") return resolution.space === 14 && resolution.reason === "fee";
			return (
				action.type === "sell" ||
				action.type === "mortgage" ||
				action.type === "pay-debt" ||
				action.type === "bankrupt"
			);
		case "card":
			return action.type === "card";
		case "takeover":
			return action.type === "takeover-accept" || action.type === "takeover-decline";
		case "auction":
			return action.type === "auction-bid" || action.type === "auction-drop";
		case "trade":
			return action.type === "trade-accept" || action.type === "trade-decline";
		case "victory":
			return false;
	}
}

/**
 * Dispatch guard for both Human and AI entry points. Resolution actions are
 * default-deny: a retained button must name the exact resolution it rendered
 * and the dialog must be ready (including a revealed card). Non-dialog actions
 * retain their explicit phase checks here so callers cannot bypass them.
 */
export function canDispatchDecisionAction(
	game: GameState,
	action: ActionRequest | AiAction,
	dialogReady: boolean,
	sourceResolution: Resolution | null = null,
): boolean {
	if (action.type === "reset") return false;
	if (action.type === "roll") return game.phase === "roll";
	if (action.type === "end-turn") return game.phase === "end-turn";
	if (action.type === "pay-fuel") return game.phase === "roll";
	if (action.type === "trade-offer") return game.phase === "roll" || game.phase === "end-turn";
	if (action.type === "thruster" && game.phase === "roll") return true;
	const resolution = game.resolution;
	if (!resolution || sourceResolution !== resolution || !dialogReady) return false;
	return matchesResolution(resolution, action);
}
