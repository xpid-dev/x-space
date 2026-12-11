import type { GameSetup } from "../../src/lib/engine/game";
import type { DeckId, GameState, PlayerCount } from "../../src/lib/engine/types";

declare global {
	// eslint-disable-next-line no-var
	var __SPACE_MONOPOLY__: {
		getState(): GameState;
		/** Queue exact die faces for upcoming rolls (consumed two at a time). */
		setDiceQueue(rolls: number[]): void;
		/** Move a ship without triggering movement effects. */
		teleport(playerIndex: number, position: number): void;
		/** Overwrite a player's credit balance directly. */
		setCredits(playerIndex: number, credits: number): void;
		/** Grant (or with `null`, release) ownership of a space to a player. */
		setOwnership(
			playerIndex: number,
			spaceIndex: number,
			opts?: { mortgaged?: boolean; outposts?: number; starbase?: boolean } | null,
		): void;
		/** Replace a deck's draw pile with an exact card sequence (top card first). */
		setDrawPile(deck: DeckId, cardIds: string[]): void;
		/** Overwrite the current round number (for Turn Limit scenarios). */
		setTurnNumber(turnNumber: number): void;
		newGame(playerCount: PlayerCount): void;
		startGame(playerCount: PlayerCount, setup: GameSetup): void;
	};
}
