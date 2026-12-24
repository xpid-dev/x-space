import {
	browserStorage,
	type GraphicsMode,
	loadGraphics,
	writeGraphics,
} from "$lib/stores/persistence";

/**
 * Milestone 5 graphics preference — the Classic HUD ⇄ Enhanced Visuals
 * switch. Pure view-layer state: it never touches the match, the save
 * envelope, or the engine. `prefers-reduced-motion` always wins
 * (`effective` collapses Enhanced → Classic), and the persisted flag lives
 * beside the save under `x-space/graphics/v1` (see `persistence.ts`).
 *
 * `createGraphicsStore(host)` is the test seam (mirrors `createSfx`): unit
 * tests inject a fake host; the browser singleton below wires localStorage,
 * capability detection, and the reduced-motion listener. Every browser
 * global read is typeof-guarded, so importing this module under Vitest's
 * node environment is safe.
 */

export type { GraphicsMode };

/** The capability snapshot `detectDefaultGraphics` reasons over. */
export interface CapabilityEnv {
	/** True when the OS asks for reduced motion. */
	readonly reducedMotion: boolean;
	/** True when a 2D canvas context can be created. */
	readonly canvas2d: boolean;
	/** True when a WebGL context could be created (probed once, then released). */
	readonly webgl: boolean;
	/** `navigator.hardwareConcurrency`, or undefined when unavailable. */
	readonly hardwareConcurrency: number | undefined;
}

/**
 * Sensible default for a fresh install (no persisted preference):
 *  - reduced motion → Classic, always (the OS preference outranks hardware);
 *  - no 2D canvas → Classic (the backdrop cannot render at all);
 *  - low-core device without WebGL → Classic (keep the crisp CSS HUD fast);
 *  - otherwise → Enhanced (a capable device, or a low-core device whose GPU
 *    stack says it can keep up).
 */
export function detectDefaultGraphics(env: CapabilityEnv): GraphicsMode {
	if (env.reducedMotion) return "classic";
	if (!env.canvas2d) return "classic";
	if (env.hardwareConcurrency !== undefined && env.hardwareConcurrency < 4 && !env.webgl) {
		return "classic";
	}
	return "enhanced";
}

/**
 * WebGL probe — cached after the first call, and the probe context is
 * released immediately via WEBGL_lose_context so detection never leaks a GPU
 * context. Any failure (including SSR/node) reads as "unsupported".
 */
let webglProbe: boolean | null = null;
function probeWebgl(): boolean {
	if (webglProbe !== null) return webglProbe;
	webglProbe = false;
	try {
		if (typeof document === "undefined") return false;
		const canvas = document.createElement("canvas");
		// "experimental-webgl" is a legacy alias; the generic string overload keeps
		// this typed without an escape cast. Either way, null means "no WebGL".
		const gl = canvas.getContext("webgl") ?? canvas.getContext("experimental-webgl");
		if (gl !== null && gl !== undefined) {
			webglProbe = true;
			const lose = (
				gl as { getExtension?(name: string): { loseContext(): void } | null }
			).getExtension?.("WEBGL_lose_context");
			lose?.loseContext();
		}
	} catch {
		webglProbe = false;
	}
	return webglProbe;
}

/** Reads the real capability environment; every global is guarded for node/SSR. */
export function readCapabilities(): CapabilityEnv {
	let reducedMotion = false;
	try {
		reducedMotion =
			typeof window !== "undefined" &&
			typeof window.matchMedia === "function" &&
			window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	} catch {
		reducedMotion = false;
	}
	let canvas2d = false;
	try {
		canvas2d =
			typeof document !== "undefined" && document.createElement("canvas").getContext("2d") !== null;
	} catch {
		canvas2d = false;
	}
	let hardwareConcurrency: number | undefined;
	try {
		const cores = (globalThis as { navigator?: { hardwareConcurrency?: unknown } }).navigator
			?.hardwareConcurrency;
		if (typeof cores === "number" && Number.isInteger(cores) && cores > 0) {
			hardwareConcurrency = cores;
		}
	} catch {
		hardwareConcurrency = undefined;
	}
	return { reducedMotion, canvas2d, webgl: probeWebgl(), hardwareConcurrency };
}

/** Injectable dependencies — the seam unit tests drive. */
export interface GraphicsHost {
	readMode(): GraphicsMode | null;
	writeMode(mode: GraphicsMode): void;
	capabilities(): CapabilityEnv;
	/** Subscribes to reduced-motion changes; returns the unsubscribe fn. */
	watchReducedMotion(onChange: (reduced: boolean) => void): () => void;
}

class GraphicsStore {
	/** The user's persisted choice (what the toggle flips). */
	mode = $state<GraphicsMode>("classic");
	/** Live OS reduced-motion preference (kept fresh by the host listener). */
	reducedMotion = $state(false);
	/** What the view layer actually renders: reduced motion always wins. */
	effective = $derived(this.reducedMotion ? "classic" : this.mode);

	#host: GraphicsHost;

	constructor(host: GraphicsHost) {
		this.#host = host;
		const env = host.capabilities();
		this.reducedMotion = env.reducedMotion;
		// A persisted preference outranks capability detection; a fresh
		// install (or a corrupt key) falls back to the detected default.
		this.mode = host.readMode() ?? detectDefaultGraphics(env);
		host.watchReducedMotion((reduced) => {
			this.reducedMotion = reduced;
		});
	}

	/** Flips the mode and persists the new choice. */
	toggle(): void {
		this.setMode(this.mode === "enhanced" ? "classic" : "enhanced");
	}

	/** Sets the mode explicitly and persists it (never touches match state). */
	setMode(mode: GraphicsMode): void {
		this.mode = mode;
		this.#host.writeMode(mode);
	}
}

/** Builds a graphics store over an injectable host — the unit-test seam. */
export function createGraphicsStore(host: GraphicsHost): GraphicsStore {
	return new GraphicsStore(host);
}

/** The browser singleton: localStorage-backed mode + live matchMedia listener. */
export const graphics = createGraphicsStore({
	readMode: () => loadGraphics(browserStorage()),
	writeMode: (mode) => writeGraphics(browserStorage(), mode),
	capabilities: readCapabilities,
	watchReducedMotion(onChange) {
		if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
			return () => {};
		}
		const query = window.matchMedia("(prefers-reduced-motion: reduce)");
		const handler = (event: MediaQueryListEvent) => onChange(event.matches);
		query.addEventListener("change", handler);
		return () => query.removeEventListener("change", handler);
	},
});
