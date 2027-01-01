import { createDiceRoller } from "./engine/game";
import type { DiceRoll, DiceRoller } from "./engine/types";

/**
 * Determinism seam for E2E tests (never patch Math.random).
 * `?dice=6,2;1,1` consumes scripted rolls sequentially, then falls back to
 * a Math.random roller once exhausted. Malformed or out-of-range input
 * throws (fail loud) instead of silently desynchronizing assertions.
 * Parse once per match; a new game rebuilds the roller from the same URL.
 */
export function parseScriptedDice(search: string): DiceRoller | null {
	const params = new URLSearchParams(search);
	const raw = params.get("dice");
	if (raw === null || raw === "") return null;
	const rolls: DiceRoll[] = raw.split(";").map((group) => {
		const faces = group.split(",");
		if (faces.length !== 2) throw new Error(`Invalid ?dice= group "${group}": expected "a,b"`);
		const parsed = faces.map((face) => {
			if (!/^[1-6]$/.test(face.trim())) {
				throw new Error(`Invalid ?dice= face "${face}": faces must be 1-6`);
			}
			return Number(face.trim());
		}) as DiceRoll;
		return parsed;
	});
	let cursor = 0;
	const fallback = createDiceRoller(Math.random);
	return () => (cursor < rolls.length ? (rolls[cursor++] as DiceRoll) : fallback());
}

export function buildDiceRoller(search: string): DiceRoller {
	return parseScriptedDice(search) ?? createDiceRoller(Math.random);
}
