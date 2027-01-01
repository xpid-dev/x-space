/**
 * Narrow deterministic test seam for E2E: Playwright sets
 * `window.__xspaceDiceQueue` (flat die values, two consumed per roll)
 * via addInitScript. Absent or malformed queues fall back to the RNG.
 * Never monkey-patches Math.random.
 */
declare global {
	interface Window {
		__xspaceDiceQueue?: number[];
	}
}

export function takeQueuedDice(): [number, number] | undefined {
	if (typeof window === "undefined") return undefined;
	const queue = window.__xspaceDiceQueue;
	if (!queue || queue.length < 2) return undefined;
	const first: number | undefined = queue[0];
	const second: number | undefined = queue[1];
	if (
		first === undefined ||
		second === undefined ||
		!Number.isInteger(first) ||
		!Number.isInteger(second) ||
		first < 1 ||
		first > 6 ||
		second < 1 ||
		second > 6
	) {
		return undefined;
	}
	queue.shift();
	queue.shift();
	return [first, second];
}
