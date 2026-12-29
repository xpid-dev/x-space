import { derived, type Readable, type Writable, writable } from "svelte/store";
import type { GraphicsMode } from "$lib/graphics/capability";
import { defaultStorage, type ReadWriteStorage } from "./storage";

export const GRAPHICS_KEY = "xspace.graphics.v1";

type StorageLike = ReadWriteStorage;

export interface GraphicsState {
	/** Persisted user preference (may be "enhanced" even when reduced motion forces Classic). */
	storedMode: GraphicsMode;
	reducedMotion: boolean;
	supportsEnhanced: boolean;
	/** Reduced motion / no support always forces Classic. */
	effectiveMode: GraphicsMode;
}

export interface GraphicsStore extends Readable<GraphicsState> {
	/** Derived effective mode: reduced motion / no support always forces Classic. */
	effectiveMode: Readable<GraphicsMode>;
	setMode: (mode: GraphicsMode) => void;
	setEnvironment: (env: { reducedMotion?: boolean; supportsEnhanced?: boolean }) => void;
}

export interface CreateGraphicsStoreOptions {
	storage?: StorageLike | null;
	defaultMode?: GraphicsMode;
	reducedMotion?: boolean;
	supportsEnhanced?: boolean;
}

function parseStored(raw: string | null): GraphicsMode | null {
	return raw === "classic" || raw === "enhanced" ? raw : null;
}

function effectiveOf(state: Omit<GraphicsState, "effectiveMode">): GraphicsMode {
	return state.reducedMotion || !state.supportsEnhanced ? "classic" : state.storedMode;
}

function withEffective(state: Omit<GraphicsState, "effectiveMode">): GraphicsState {
	return { ...state, effectiveMode: effectiveOf(state) };
}

/**
 * Factory so tests can inject storage/env; the singleton uses real
 * localStorage. Reading a corrupt/invalid stored value falls back to
 * the detected default without throwing; writes are best-effort only
 * and happen on explicit setMode — never on subscribe, so a detected
 * default can never clobber a valid stored preference.
 */
export function createGraphicsStore(options: CreateGraphicsStoreOptions = {}): GraphicsStore {
	const storage = options.storage === undefined ? defaultStorage() : options.storage;
	let stored: GraphicsMode = options.defaultMode ?? "classic";
	try {
		stored = parseStored(storage?.getItem(GRAPHICS_KEY) ?? null) ?? stored;
	} catch {
		// Hostile storage: keep the detected default.
	}
	const inner: Writable<GraphicsState> = writable(
		withEffective({
			storedMode: stored,
			reducedMotion: options.reducedMotion ?? false,
			supportsEnhanced: options.supportsEnhanced ?? false,
		}),
	);
	return {
		subscribe: inner.subscribe,
		effectiveMode: derived(inner, (state) => state.effectiveMode),
		setMode: (mode: GraphicsMode) => {
			inner.update((state) =>
				state.storedMode === mode ? state : withEffective({ ...state, storedMode: mode }),
			);
			try {
				storage?.setItem(GRAPHICS_KEY, mode);
			} catch {
				// Preference only; storage failures must never break play.
			}
		},
		setEnvironment: (env) => {
			inner.update((state) =>
				withEffective({
					...state,
					...(env.reducedMotion !== undefined ? { reducedMotion: env.reducedMotion } : {}),
					...(env.supportsEnhanced !== undefined ? { supportsEnhanced: env.supportsEnhanced } : {}),
				}),
			);
		},
	};
}

/** Singleton. Initialised from storage only; the browser probe runs in +page onMount. */
export const graphics: GraphicsStore = createGraphicsStore();
