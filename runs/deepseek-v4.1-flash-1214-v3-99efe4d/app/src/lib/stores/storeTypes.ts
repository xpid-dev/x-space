import type { GameModifiers, PlayerSetup } from "$lib/engine/types";

export interface StartGameOptions {
	players?: readonly PlayerSetup[];
	modifiers?: Partial<GameModifiers>;
	rng?: () => number;
}

export interface LastGameConfig {
	count: 2 | 3 | 4;
	players: PlayerSetup[];
	modifiers: GameModifiers;
}

export interface TurnAnnouncement {
	id: number;
	playerId: number;
	round: number;
}
