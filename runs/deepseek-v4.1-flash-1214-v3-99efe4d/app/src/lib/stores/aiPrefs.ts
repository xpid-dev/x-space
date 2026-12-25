import type { StorageLike } from "./persistence";

export type AiSpeed = "normal" | "fast";
export type EffectiveAiSpeed = AiSpeed | "instant";

export const AI_SPEED_KEY = "x-space:ai-speed";
export const DEFAULT_AI_SPEED: AiSpeed = "normal";

/** Pacing used by the view-layer controller (reduced motion overrides to 0). */
export const AI_STEP_DELAY_MS: Record<EffectiveAiSpeed, number> = {
	normal: 800,
	fast: 220,
	instant: 0,
};

export const AI_SPEED_LABELS: Record<EffectiveAiSpeed, string> = {
	normal: "Normal",
	fast: "Fast",
	instant: "Instant",
};

function defaultStorage(): StorageLike | null {
	try {
		if (typeof localStorage === "undefined") return null;
		return localStorage;
	} catch {
		return null;
	}
}

export function normalizeAiSpeed(value: unknown): AiSpeed {
	return value === "fast" ? "fast" : "normal";
}

export function loadAiSpeed(storage: StorageLike | null = defaultStorage()): AiSpeed {
	if (!storage) return DEFAULT_AI_SPEED;
	try {
		return normalizeAiSpeed(storage.getItem(AI_SPEED_KEY));
	} catch {
		return DEFAULT_AI_SPEED;
	}
}

export function saveAiSpeed(
	speed: AiSpeed,
	storage: StorageLike | null = defaultStorage(),
): boolean {
	if (!storage) return false;
	try {
		storage.setItem(AI_SPEED_KEY, normalizeAiSpeed(speed));
		return true;
	} catch {
		return false;
	}
}

/** Reduced motion always forces instant stepping without altering the stored speed. */
export function effectiveAiSpeed(speed: AiSpeed, reducedMotion: boolean): EffectiveAiSpeed {
	return reducedMotion ? "instant" : normalizeAiSpeed(speed);
}

export function aiTurnDelayMs(speed: AiSpeed, reducedMotion: boolean): number {
	return AI_STEP_DELAY_MS[effectiveAiSpeed(speed, reducedMotion)];
}
