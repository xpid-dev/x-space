import { type Writable, writable } from "svelte/store";
import { defaultStorage, type ReadWriteStorage } from "./storage";

export const AI_SPEED_KEY = "xspace.ai-speed.v1";

export type AiSpeed = "normal" | "fast";

export const AI_SPEED_DELAYS_MS: Record<AiSpeed, number> = {
	normal: 700,
	fast: 200,
};

/** Reduced motion always steps instantly, regardless of the stored speed. */
export function aiDelayMs(speed: AiSpeed, reducedMotion: boolean): number {
	return reducedMotion ? 0 : AI_SPEED_DELAYS_MS[speed];
}

type StorageLike = ReadWriteStorage;

export interface AiSpeedStore extends Writable<AiSpeed> {
	setSpeed: (speed: AiSpeed) => void;
}

export interface CreateAiSpeedStoreOptions {
	storage?: StorageLike | null;
	defaultSpeed?: AiSpeed;
}

function parseStored(raw: string | null): AiSpeed | null {
	return raw === "normal" || raw === "fast" ? raw : null;
}

/**
 * Mirrors the graphics store shape: injectable storage, best-effort
 * writes on explicit set only (never on creation, so a stored
 * preference is never clobbered), corrupt values fall back to default.
 */
export function createAiSpeedStore(options: CreateAiSpeedStoreOptions = {}): AiSpeedStore {
	const storage = options.storage === undefined ? defaultStorage() : options.storage;
	let initial: AiSpeed = options.defaultSpeed ?? "normal";
	try {
		initial = parseStored(storage?.getItem(AI_SPEED_KEY) ?? null) ?? initial;
	} catch {
		// Hostile storage: keep the default.
	}
	const inner: Writable<AiSpeed> = writable(initial);
	return {
		subscribe: inner.subscribe,
		set: inner.set,
		update: inner.update,
		setSpeed: (speed: AiSpeed) => {
			inner.set(speed);
			try {
				storage?.setItem(AI_SPEED_KEY, speed);
			} catch {
				// Preference only; storage failures must never break play.
			}
		},
	};
}

/** Singleton. Initialised from storage only. */
export const aiSpeed: AiSpeedStore = createAiSpeedStore();
