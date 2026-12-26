/**
 * AI Speed preference (Normal / Fast) — persisted separately from the
 * game save (`x-space:ai-speed:v1`), mirroring `graphics.ts`. Pure and
 * injectable. `prefers-reduced-motion` always steps instantly (delay 0)
 * regardless of the stored speed, matching the Graphics hard gate.
 */

import type { StorageLike } from "$lib/stores/persistence";

export type AiSpeed = "normal" | "fast";

export const AI_SPEED_KEY = "x-space:ai-speed:v1";

export const AI_SPEED_DELAYS_MS: Record<AiSpeed, number> = { normal: 700, fast: 250 };

export function delayForSpeed(speed: AiSpeed, reducedMotion: boolean): number {
	return reducedMotion ? 0 : AI_SPEED_DELAYS_MS[speed];
}

function isAiSpeed(value: string | null): value is AiSpeed {
	return value === "normal" || value === "fast";
}

export function loadAiSpeed(storage: StorageLike): AiSpeed {
	try {
		return isAiSpeed(storage.getItem(AI_SPEED_KEY))
			? (storage.getItem(AI_SPEED_KEY) as AiSpeed)
			: "normal";
	} catch {
		return "normal";
	}
}

export function saveAiSpeed(storage: StorageLike, speed: AiSpeed): void {
	try {
		storage.setItem(AI_SPEED_KEY, speed);
	} catch {
		// Quota / private-mode failures must never break a turn.
	}
}
