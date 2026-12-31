/**
 * Deterministic E2E helpers: a headless engine mirror driven by the same
 * `?testSeed=` seam the browser uses, plus a seed search that guarantees a
 * mission covering Earth flybys, both wormholes, and Black Hole capture +
 * escape within a bounded number of turns.
 */
import { createGame, createSeededRng, endTurn, rollDiceAndMove } from "../../src/lib/engine/game";
import type { GameState } from "../../src/lib/engine/types";

export interface MissionEventFlags {
	earthPass: boolean;
	warpAlpha: boolean;
	warpBeta: boolean;
	capture: boolean;
	escape: boolean;
}

export const ALL_EVENT_KEYS = ["earthPass", "warpAlpha", "warpBeta", "capture", "escape"] as const;

export type EventKey = (typeof ALL_EVENT_KEYS)[number];

export interface SimulatedMission {
	seed: number;
	flags: MissionEventFlags;
	rolls: number;
}

function detectEvents(before: GameState, after: GameState): EventKey[] {
	const activeIndex = before.currentPlayerIndex;
	const beforePlayer = before.players[activeIndex];
	const afterPlayer = after.players[activeIndex];
	const events: EventKey[] = [];
	if (!beforePlayer || !afterPlayer || !after.lastRoll) return events;

	const total = after.lastRoll.total;
	const rawTarget = (beforePlayer.position + total) % 28;
	if (beforePlayer.position + total >= 28) events.push("earthPass");
	if (rawTarget === 7 && afterPlayer.position === 21) events.push("warpAlpha");
	if (rawTarget === 21 && afterPlayer.position === 7) events.push("warpBeta");
	if (afterPlayer.inBlackHole && !beforePlayer.inBlackHole) events.push("capture");
	if (beforePlayer.inBlackHole && !afterPlayer.inBlackHole) events.push("escape");
	return events;
}

/** Roll one turn on the mirror and report which mission events fired. */
export function mirrorRoll(
	state: GameState,
	rng: () => number,
): { state: GameState; events: EventKey[] } {
	const before = state;
	const next = rollDiceAndMove(state, rng);
	return { state: endTurn(next), events: detectEvents(before, next) };
}

/** Find a seed whose 2-player mission shows every required mechanic. */
export function findMissionSeed(maxSeeds = 800, maxTurns = 60): SimulatedMission {
	for (let seed = 1; seed <= maxSeeds; seed += 1) {
		const rng = createSeededRng(seed);
		let state = createGame(2);
		const flags: MissionEventFlags = {
			earthPass: false,
			warpAlpha: false,
			warpBeta: false,
			capture: false,
			escape: false,
		};
		let rolls = 0;
		for (let turn = 0; turn < maxTurns; turn += 1) {
			const result = mirrorRoll(state, rng);
			state = result.state;
			rolls += 1;
			for (const key of result.events) flags[key] = true;
			if (ALL_EVENT_KEYS.every((key) => flags[key])) break;
		}
		if (ALL_EVENT_KEYS.every((key) => flags[key])) {
			return { seed, flags, rolls };
		}
	}
	throw new Error("No seed covering all mission events found");
}
