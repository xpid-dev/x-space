/**
 * Dice roller for E2E determinism: returns a `DiceRoller` that serves the
 * `?dice=` queue in order (via `parseDiceQueue`) and falls back to uniform
 * random faces once the queue is exhausted. Never patches Math.random.
 */

import type { DiceRoller } from "$lib/engine/types";
import { parseDiceQueue } from "./seams";

export function createDiceQueue(search: string): DiceRoller {
	const queue = parseDiceQueue(search);
	let index = 0;
	return () => {
		const queued = queue[index];
		if (queued && index < queue.length) {
			index += 1;
			return [queued[0] as number, queued[1] as number];
		}
		return [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];
	};
}
