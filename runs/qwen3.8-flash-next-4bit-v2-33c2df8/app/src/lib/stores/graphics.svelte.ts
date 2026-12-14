/**
 * Reactive Graphics Mode store (Milestone 5).
 *
 * Holds the one piece of *display* preference the app keeps: which graphics
 * tier to render (`Classic HUD` = flat CSS baseline vs `Enhanced Visuals` =
 * canvas parallax backdrop, per-tile ship stepping, warp/vortex/flyby FX).
 *
 * Rules the UI relies on:
 * - The default is auto-detected from the device's capabilities (`detectGraphicsMode`)
 *   and `prefers-reduced-motion` keeps heavy animation switched OFF while that
 *   preference is on — even if the player manually picks Enhanced Visuals.
 * - A manual choice is persisted (versioned slot, corrupt payloads rejected) and
 *   survives reloads; mid-game toggling only swaps the view layer — the engine
 *   state lives in `session.svelte.ts` and is never touched from here.
 * - The rAF loop registry (`startLoop`/`stopLoop`/`activeLoops`) gives the app
 *   one auditable counter for canvas loops, so a mode toggle or new match can
 *   provably leave zero runaway `requestAnimationFrame` loops behind.
 */

import {
	type DeviceCapabilities,
	detectGraphicsMode,
	type GraphicsMode,
	isLowPower,
	probeDeviceCapabilities,
} from "./capabilities";
import { defaultStorage, type StorageLike } from "./persistence";

/* -------------------------------- persistence ------------------------------- */

/** The settings slot — versioned key AND payload, mirroring the autosave slot discipline. */
export const GRAPHICS_KEY = "space-monopoly.graphics.v1";

interface GraphicsFile {
	readonly version: number;
	readonly mode: GraphicsMode;
}

/** What lives inside the slot, validated before use (anything else = no choice made). */
function decodeChoice(raw: string): GraphicsMode | null {
	try {
		const parsed = JSON.parse(raw) as Partial<GraphicsFile> | null;
		if (parsed?.version === 1 && (parsed.mode === "classic" || parsed.mode === "enhanced")) {
			return parsed.mode;
		}
	} catch {
		/* unparseable = corrupt */
	}
	return null;
}

/* ---------------------------------- the seam --------------------------------- */

/** Everything the store needs from the platform (injectable so tests fake a device). */
export interface GraphicsEnv {
	readonly storage: StorageLike | null;
	readonly caps: DeviceCapabilities;
}

/** The live browser environment, behind null-safe probes. */
export function browserGraphicsEnv(): GraphicsEnv {
	return { storage: defaultStorage(), caps: probeDeviceCapabilities() };
}

/* ---------------------------------- the store -------------------------------- */

export class GraphicsSettings {
	/** The raw display choice (the persisted setting; `enhanced` may veto it under reduced motion). */
	mode = $state<GraphicsMode>("classic");

	#env: GraphicsEnv;

	/** Live `prefers-reduced-motion` state — kept current via a matchMedia listener. */
	#reducedMotion = $state(false);

	/** Live canvas rAF loops (the backdrop registers one) — leak-proof teardown proof. */
	#loops = new Set<number>();

	#loopSeq = 0;

	#mql: MediaQueryList | null = null;

	#onMotionChange: ((event: MediaQueryListEvent) => void) | null = null;

	constructor(env: GraphicsEnv = browserGraphicsEnv()) {
		this.#env = env;
		this.#reducedMotion = env.caps.reducedMotion;
		const choice = env.storage === null ? null : this.#read();
		this.mode = choice ?? detectGraphicsMode(env.caps);
		// Follow the OS motion preference live while the page stays open…
		if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
			const mql = window.matchMedia("(prefers-reduced-motion: reduce)");
			this.#reducedMotion = mql.matches;
			const onChange = (event: MediaQueryListEvent): void => {
				this.#reducedMotion = event.matches;
			};
			this.#mql = mql;
			this.#onMotionChange = onChange;
			mql.addEventListener("change", onChange);
		}
	}

	/** True while `prefers-reduced-motion` is honoured (heavy animation off). */
	get reducedMotion(): boolean {
		return this.#reducedMotion;
	}

	/** True when the Enhanced Visuals layer actually renders (mode chosen AND motion allowed). */
	get enhanced(): boolean {
		return this.mode === "enhanced" && !this.#reducedMotion;
	}

	/** True on devices the app treats as low-power (sparse starfields, cheap motion at best). */
	get weak(): boolean {
		return isLowPower(this.#env.caps);
	}

	/** Read the persisted choice (rejecting + deleting anything corrupt). */
	#read(): GraphicsMode | null {
		const storage = this.#env.storage;
		if (storage === null) return null;
		let raw: string | null = null;
		try {
			raw = storage.getItem(GRAPHICS_KEY);
		} catch {
			return null;
		}
		if (raw === null) return null;
		const mode = decodeChoice(raw);
		if (mode === null) {
			try {
				storage.removeItem(GRAPHICS_KEY);
			} catch {
				/* a read-only storage still gets a sane default */
			}
		}
		return mode;
	}

	#write(mode: GraphicsMode): void {
		const storage = this.#env.storage;
		if (storage === null) return;
		try {
			const file: GraphicsFile = { version: 1, mode };
			storage.setItem(GRAPHICS_KEY, JSON.stringify(file));
		} catch {
			/* private mode / full disk: the choice still applies to this session */
		}
	}

	/** Switch the display tier mid-game — view layer only; game state is never touched. */
	setMode(mode: GraphicsMode): void {
		if (mode === this.mode) return;
		this.mode = mode;
		this.#write(mode);
	}

	/* ----------------------------- canvas loop registry ----------------------------- */

	/** Mint a unique loop id (canvas animation loops register under one). */
	nextLoopId(): number {
		return ++this.#loopSeq;
	}

	startLoop(id: number): void {
		this.#loops.add(id);
	}

	stopLoop(id: number): void {
		this.#loops.delete(id);
	}

	/** Live rAF loops still running (0 = every canvas loop was cancelled on teardown). */
	activeLoops(): number {
		return this.#loops.size;
	}

	/* --------------------------------- test seam --------------------------------- */

	/** State snapshot for the `?e2e=1` Playwright seam (never a gameplay path). */
	snapshot(): {
		mode: GraphicsMode;
		enhanced: boolean;
		reducedMotion: boolean;
		activeLoops: number;
	} {
		return {
			mode: this.mode,
			enhanced: this.enhanced,
			reducedMotion: this.#reducedMotion,
			activeLoops: this.activeLoops(),
		};
	}

	/** Detach platform listeners (the app-wide singleton never unmounts; kept for test isolation). */
	destroy(): void {
		if (this.#mql !== null && this.#onMotionChange !== null) {
			this.#mql.removeEventListener("change", this.#onMotionChange);
			this.#mql = null;
			this.#onMotionChange = null;
		}
		this.#loops.clear();
	}
}

/**
 * The app-wide singleton. Created at module scope so the E2E test seam and the
 * canvas backdrop read the same source of truth the settings toggle writes to.
 */
export function createGraphics(env: GraphicsEnv = browserGraphicsEnv()): GraphicsSettings {
	return new GraphicsSettings(env);
}

export const graphics = createGraphics();
