/**
 * AI Speed — the persisted pacing preference for the AI turn controller.
 *
 * Pure/store-boundary module: never touches the DOM directly; a `storage`
 * argument is accepted for tests. The speed is presentation-only (how long
 * the AI pauses between turns) — never game state. Corrupt values are
 * discarded and fall back to the default.
 */

export type AiSpeed = "normal" | "fast";

export const AI_SPEED_KEY = "space-monopoly:ai-speed";

export const AI_SPEED_DEFAULT: AiSpeed = "normal";

/** Per-step delays (ms) per speed — pacing only, never game input. */
export const AI_SPEED_DELAYS: Record<AiSpeed, number> = {
	normal: 850,
	fast: 300,
};

/** Reduced-motion kill-switch: AI steps instantly. */
export const AI_SPEED_DELAY_REDUCED = 0;

export interface StorageLike {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
}

function defaultStorage(): StorageLike | undefined {
	try {
		const storage = globalThis.localStorage;
		return storage ?? undefined;
	} catch {
		return undefined;
	}
}

function isAiSpeed(value: unknown): value is AiSpeed {
	return value === "normal" || value === "fast";
}

/** Read the persisted speed. Corrupt values are discarded — returns null. */
export function readAiSpeed(storage?: StorageLike): AiSpeed | null {
	const target = storage ?? defaultStorage();
	if (!target) return null;
	let raw: string | null;
	try {
		raw = target.getItem(AI_SPEED_KEY);
	} catch {
		return null;
	}
	if (raw === null) return null;
	if (isAiSpeed(raw)) return raw;
	try {
		target.removeItem(AI_SPEED_KEY);
	} catch {
		// Swallow — best-effort cleanup.
	}
	return null;
}

/** Write the speed. Never throws (quota/private-mode/unavailable → silent). */
export function writeAiSpeed(speed: AiSpeed, storage?: StorageLike): void {
	const target = storage ?? defaultStorage();
	if (!target) return;
	if (!isAiSpeed(speed)) return;
	try {
		target.setItem(AI_SPEED_KEY, speed);
	} catch {
		// Swallow — persistence is best-effort.
	}
}
