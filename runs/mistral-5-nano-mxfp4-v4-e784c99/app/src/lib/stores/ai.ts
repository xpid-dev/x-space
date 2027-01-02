import type { SaveStorage } from "./persistence";

export const AI_SPEED_KEY = "space-monopoly.ai-speed";
export const AI_PAUSE_MS = 600;
export const FAST_AI_SCALE = 0.4;

export type AiSpeed = "normal" | "fast";

export function isAiSpeed(value: unknown): value is AiSpeed {
	return value === "normal" || value === "fast";
}

export function readAiSpeedPreference(storage: SaveStorage): AiSpeed {
	try {
		const value: unknown = JSON.parse(storage.getItem(AI_SPEED_KEY) ?? '"normal"');
		return isAiSpeed(value) ? value : "normal";
	} catch {
		return "normal";
	}
}

export function writeAiSpeedPreference(storage: SaveStorage, speed: AiSpeed): boolean {
	try {
		storage.setItem(AI_SPEED_KEY, JSON.stringify(speed));
		return true;
	} catch {
		return false;
	}
}

export function aiPauseMs(speed: AiSpeed, reducedMotion: boolean): number {
	if (reducedMotion) return 0;
	return Math.round(AI_PAUSE_MS * (speed === "fast" ? FAST_AI_SCALE : 1));
}

export function aiMotionScale(speed: AiSpeed, animationsEnabled: boolean): number {
	if (!animationsEnabled) return 0;
	return speed === "fast" ? FAST_AI_SCALE : 1;
}

/** AI Speed never rewrites Human choreography; reduced motion remains instant. */
export function turnMotionScale(
	speed: AiSpeed,
	animationsEnabled: boolean,
	aiTurnActive: boolean,
): number {
	if (!animationsEnabled) return 0;
	return aiTurnActive ? aiMotionScale(speed, true) : 1;
}
