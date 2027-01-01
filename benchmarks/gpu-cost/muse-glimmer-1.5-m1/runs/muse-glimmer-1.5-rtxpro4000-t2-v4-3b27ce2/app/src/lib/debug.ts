import type { DicePair } from "$lib/engine/types.js";

declare global {
	interface Window {
		__xspaceDebug?: {
			setDice: (dice: DicePair) => void;
			queuedDice: () => DicePair | null;
		};
	}
}

export function installDebugSeam(
	setQueued: (dice: DicePair) => void,
	getQueued: () => DicePair | null,
): void {
	window.__xspaceDebug = { setDice: setQueued, queuedDice: getQueued };
}
