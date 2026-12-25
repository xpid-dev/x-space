import type { DiceRoll, GamePhase, GameState } from "$lib/engine/types";

declare module "*?raw" {
	const content: string;
	export default content;
}

declare global {
	interface Window {
		__xSpaceTest?: {
			forceDice(rolls: DiceRoll[]): void;
			clearDice(): void;
			loadState(state: GameState): void;
			getAiState(): {
				activeActorId: number | null;
				activeController: "human" | "ai" | null;
				activeProfile: "conservative" | "aggressive" | null;
				locked: boolean;
				busy: boolean;
				pending: boolean;
				pendingPhase: GamePhase | null;
				storedSpeed: "normal" | "fast";
				effectiveSpeed: "normal" | "fast" | "instant";
			};
			setAiSpeed(speed: "normal" | "fast"): void;
			cancelAi(): void;
		};
	}
}
