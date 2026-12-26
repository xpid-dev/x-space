/**
 * Resume / discard handlers for a saved envelope. Pure-ish: the caller
 * owns all `$state` and passes setters, so `+page.svelte` stays thin.
 * Restores `pending*` verbatim — re-deriving a landing would re-draw
 * cards or drop buy offers. `displayPositions` is re-synced from the
 * settled engine positions (animation state is never persisted).
 */

import { cardById } from "$lib/engine/cards";
import type { GameState } from "$lib/engine/types";
import type { PendingDebt, SaveEnvelope } from "$lib/stores/persistence";

export interface ResumeTarget {
	setGame: (game: GameState) => void;
	setPendingAction: (action: SaveEnvelope["pendingAction"]) => void;
	setPendingDebt: (debt: PendingDebt | null) => void;
	setPendingCard: (card: ReturnType<typeof cardById> | null) => void;
	setPendingAuction: (auction: SaveEnvelope["pendingAuction"]) => void;
	setPendingTrade: (trade: SaveEnvelope["pendingTrade"]) => void;
	setLastResult: (result: null) => void;
	setLog: (log: string[]) => void;
	setDisplayPositions: (positions: Record<number, number>) => void;
	setScreen: (screen: "board") => void;
	setSavedEnvelope: (envelope: null) => void;
	showHandoff: (player: GameState["players"][number], round: number) => void;
}

export function resumeGameFrom(envelope: SaveEnvelope, target: ResumeTarget): void {
	target.setGame(envelope.game);
	target.setPendingAction(envelope.pendingAction);
	target.setPendingDebt(envelope.pendingDebt);
	target.setPendingAuction(envelope.pendingAuction);
	target.setPendingTrade(envelope.pendingTrade);
	try {
		target.setPendingCard(envelope.pendingCardId ? cardById(envelope.pendingCardId) : null);
	} catch {
		target.setPendingCard(null);
	}
	target.setSavedEnvelope(null);
	target.setLastResult(null);
	const active = envelope.game.players[envelope.game.currentPlayerIndex];
	target.setLog([
		`Match resumed — ${active?.name ?? "Player"} to move (round ${envelope.game.round}).`,
	]);
	target.setDisplayPositions(
		Object.fromEntries(envelope.game.players.map((p) => [p.id, p.position])),
	);
	target.setScreen("board");
	if (active) target.showHandoff(active, envelope.game.round);
}
