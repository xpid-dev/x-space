// See https://svelte.dev/docs/kit/types#app.d.ts
declare global {
	interface Window {
		/**
		 * Narrow deterministic seam used by Playwright E2E specs. Never used by
		 * gameplay code paths; dice queue entries are consumed only when present.
		 */
		__spaceTest?: {
			queueDice: (rolls: ReadonlyArray<readonly [number, number]>) => void;
			clearDice: () => void;
			setPlayerPosition: (playerIndex: number, spaceIndex: number) => void;
			setPlayerCredits: (playerIndex: number, credits: number) => void;
			setHolding: (
				spaceIndex: number,
				ownerId: number | null,
				upgrades?: number,
				mortgaged?: boolean,
			) => void;
			stackDeck: (
				deck: import("$lib/engine/types").CardDeckId,
				cardIds: readonly import("$lib/engine/types").CardId[],
			) => boolean;
			setRound: (round: number) => void;
			getState: () => import("$lib/engine/types").GameState | null;
			getGraphicsDiagnostics: () => import("$lib/graphics/diagnostics").GraphicsDiagnosticsSnapshot;
		};
	}
}

export {};
