import { createGame } from "$lib/engine/game";
import { PLAYER_COUNTS } from "$lib/engine/rules";
import type {
	GameOptions,
	GameState,
	PlayerCount,
	PlayerSetup,
	RandomSource,
	SpeedModifiers,
} from "$lib/engine/types";
import { createScenario, type Scenario } from "./scenarios";

export function createStartedGame(
	playerCountOrPlayers: PlayerCount | readonly PlayerSetup[],
	modifiers: SpeedModifiers,
	random: RandomSource,
	scenario: Scenario | null,
): { count: PlayerCount; next: GameState } {
	const count = PLAYER_COUNTS.find(
		(candidate) =>
			candidate ===
			(typeof playerCountOrPlayers === "number"
				? playerCountOrPlayers
				: playerCountOrPlayers.length),
	);
	if (!count) throw new RangeError(`Player count must be one of ${PLAYER_COUNTS.join(", ")}`);
	const options: GameOptions = {
		modifiers,
		random,
		...(typeof playerCountOrPlayers === "number" ? {} : { players: playerCountOrPlayers }),
	};
	return {
		count,
		next: scenario ? createScenario(scenario, count, options) : createGame(count, options),
	};
}
