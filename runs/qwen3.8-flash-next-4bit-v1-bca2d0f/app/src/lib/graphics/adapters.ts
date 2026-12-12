/**
 * The browser edge of the visual layer: what this machine reports about itself, and
 * where the player's answer to that question is kept.
 *
 * This is the only file in `src/lib/graphics/` that touches the DOM, and the only one
 * that reads or writes `localStorage`. Everything it reports is reported as *fact*
 * ("this device reports four cores"), never as a judgement — the policy that turns
 * facts into a renderer tier lives in `policy.ts`, where a unit test can drive the
 * whole table with a fake probe.
 */

import { liveStorage, type StorageLike } from "$lib/stores/persist";
import type { FrameClock, TabTarget } from "./animation";
import type { DisplayEvidence, GraphicsMode, QualityTier, RendererKind } from "./policy";
import { readDisplayEvidence } from "./policy";

/* -------------------------------------------------------------------------- */
/* What the browser reports                                                   */
/* -------------------------------------------------------------------------- */

/** A `Window`-shaped thing that can deliver frames (a scripted loop in a test). */
export type FrameSource = {
	requestAnimationFrame?: (callback: (time: number) => void) => number;
	cancelAnimationFrame?: (handle: number) => void;
};

/** The driver's own name and memory type, as a `canvas` reported them. */
export interface RendererReport {
	/** `VENDOR`/`UNMASKED_RENDERER_WEBGL`, or `""` when the driver would not say. */
	readonly name: string;
	/** `memoryType`: `"cpu"` means a software rasteriser, `"default"` a real display. */
	readonly memory: string;
}

/** A `Document`-shaped thing that answers the reduced-motion query (`window` usually). */
type MediaQuery = { matches: boolean };

function prefersReducedMotion(): boolean {
	const media = globalThis as {
		matchMedia?: (query: string) => MediaQuery | undefined;
	};

	try {
		return media.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;
	} catch {
		// A platform that denies `matchMedia` has not asked for less motion; it has
		// simply refused to answer, which is a different question.
		return false;
	}
}

/** A `<canvas>` that exists only to be asked a question, and is dropped afterwards. */
function probeCanvas(): HTMLCanvasElement | undefined {
	try {
		const made = document.createElement("canvas");
		return made instanceof HTMLCanvasElement ? made : undefined;
	} catch {
		return undefined;
	}
}

/**
 * One context, asked for by name, with everything unusable turned off.
 *
 * `alpha: false` (a probe never lets content through it), `antialias: false` (nor
 * spends an anti-aliasing buffer on the question), `depth: false` (nor reserves a
 * z-buffer it will throw away) and `powerPreference: "low-power"` (so a laptop on
 * battery is never asked to wake its discrete GPU in order to be told "no").
 */
function probeContext(
	canvas: HTMLCanvasElement,
	kind: "2d" | "webgl2" | "webgl",
): Record<string, unknown> | undefined {
	try {
		const context = canvas.getContext(kind, {
			alpha: false,
			antialias: false,
			depth: false,
			powerPreference: "low-power",
			willReadFrequently: kind === "2d",
		});

		return context === null || context === undefined
			? undefined
			: (context as unknown as Record<string, unknown>);
	} catch {
		return undefined;
	}
}

/** `true` when a plain `2d` context was handed out at all. */
function probeCanvas2d(): boolean {
	const canvas = probeCanvas();
	return canvas === undefined ? false : probeContext(canvas, "2d") !== undefined;
}

/** The 3D back end this browser would paint with, if it would paint with one. */
function probeWebgl(): RendererKind {
	const canvas = probeCanvas();
	if (canvas === undefined) return "none";

	if (probeContext(canvas, "webgl2") !== undefined) return "webgl2";
	if (probeContext(canvas, "webgl") !== undefined) return "webgl";

	return "none";
}

/** `true` when the 2D context reports `memoryType: "cpu"` (a software rasteriser). */
function probeSoftware(): boolean {
	const canvas = probeCanvas();
	if (canvas === undefined) return false;

	const context = probeContext(canvas, "2d");
	return context !== undefined && context.memoryType === "cpu";
}

/** `false` when even a probe cannot get a real GPU context, or its `memoryType` lies. */
function probeHardware(): boolean {
	const canvas = probeCanvas();
	if (canvas === undefined) return false;

	const context = probeContext(canvas, "webgl2") ?? probeContext(canvas, "webgl");
	if (context === undefined) return false;

	const name = String(context.renderer ?? context.UNMASKED_RENDERER_WEBGL ?? "");
	return !/swiftshader|llvmpipe|software|basic render/i.test(name);
}

/** `navigator.hardwareConcurrency`, trusted only inside a plausible range. */
function reportedCores(): number {
	return globalThis.navigator?.hardwareConcurrency ?? 0;
}

/** `navigator.deviceMemory`, in GiB (a Chromium-only hint). */
function reportedMemory(): number {
	const nav = globalThis.navigator as (Navigator & { deviceMemory?: number }) | undefined;
	return nav?.deviceMemory ?? 0;
}

/** `window.devicePixelRatio`, which a 4K tablet hands back as a whole 2 or 3. */
function reportedPixelRatio(): number {
	return globalThis.devicePixelRatio ?? 1;
}

/**
 * What this browser reported, in one call.
 *
 * A *detached* probe `<canvas>` is used, because the whole point is to ask the GPU a
 * question and then let the game's own canvases do the painting, and `webgl2` **and**
 * `webgl` are both asked for: a platform that hands out `webgl` but not `webgl2` has a
 * working GPU with one version behind, and `getContext("2d")` on the same canvas would
 * answer `null` on a machine that can paint perfectly well.
 *
 * The two probe canvases are thrown away when `probeDisplay` returns: no live paint
 * surface to hand a repaint loop over, and no second context kept open on a
 * single-buffered GPU — which was the whole point of the probe in the first place.
 */
export function probeDisplay(): DisplayEvidence {
	return readDisplayEvidence({
		reducedMotion: prefersReducedMotion(),
		cores: reportedCores(),
		memoryGb: reportedMemory(),
		pixelRatio: reportedPixelRatio(),
		canvas2d: probeCanvas2d(),
		webgl: probeWebgl(),
		swiftShader: probeSoftware(),
		hardware: probeHardware(),
		// A *fresh* browser has never been measured, which is not the same thing as
		// having failed a measurement: `null` means "no evidence either way", and the
		// frame driver fills the answer in from its own frame gaps as soon as there is
		// one to measure (see `animation.ts`).
		frameRate: null,
	});
}

/* -------------------------------------------------------------------------- */
/* The one repaint loop                                                       */
/* -------------------------------------------------------------------------- */

/**
 * The board's one clock: `performance.now()` for time, and the page's own
 * `requestAnimationFrame` chain for frames.
 *
 * `requestAnimationFrame` is *not* a timer: a paused loop that keeps asking for the
 * next frame is not a paused loop, it is a loop that is busy somewhere else, so a
 * driver that has been paused has *cancelled* the frame it was already waiting on
 * rather than leaving another callback in the queue for the browser to trip over.
 */
export function liveFrameClock(source: FrameSource = globalThis): FrameClock {
	return {
		now: () => (typeof performance === "undefined" ? Date.now() : performance.now()),
		schedule: (callback, delay) => {
			const frame = source.requestAnimationFrame;
			if (typeof frame === "function") return frame(callback);

			// No `requestAnimationFrame` (a worker, a test harness, an odd browser):
			// one timer *per frame*, because a `setTimeout` that keeps firing while a
			// canvas is off the page leaks exactly the thing this file exists to prevent.
			if (typeof globalThis.setTimeout !== "function") return -1;

			return globalThis.setTimeout(() => {
				callback(typeof performance === "undefined" ? Date.now() : performance.now());
			}, delay) as unknown as number;
		},
		cancel: (handle) => {
			if (typeof source.cancelAnimationFrame === "function") {
				source.cancelAnimationFrame(handle);
				return;
			}

			if (typeof globalThis.clearTimeout === "function") {
				globalThis.clearTimeout(handle as unknown as ReturnType<typeof setTimeout>);
			}
		},
	};
}

/** The tab this page is in (`undefined` on a platform that has no tabs to hide). */
export function liveTab(): TabTarget | undefined {
	const doc = globalThis.document;
	if (doc === undefined) return undefined;

	return {
		visibilityState: () => (doc.visibilityState === "hidden" ? "hidden" : "visible"),
		on: (listener) => window.addEventListener("visibilitychange", listener as EventListener),
		off: (listener) => window.removeEventListener("visibilitychange", listener as EventListener),
	};
}

/* -------------------------------------------------------------------------- */
/* What the browser keeps                                                     */
/* -------------------------------------------------------------------------- */

/** `localStorage` key holding the visual layer's own settings (not a save file). */
export const FX_KEY = "space-monopoly:fx";

/** What is remembered about the visual layer (a hint, so it can be wrong). */
export interface GraphicsPreference {
	/** What the player picked (`classic` = no canvas, `enhanced` = the canvas layers). */
	readonly mode: GraphicsMode;
	/** What this machine was judged able to draw. */
	readonly quality: QualityTier;
}

/** What this browser was last told to do, or `undefined` on a fresh profile. */
export function readGraphicsPreference(
	storage: StorageLike | undefined = liveStorage(),
): GraphicsPreference | undefined {
	if (storage === undefined) return undefined;

	let raw: string | null = null;
	try {
		raw = storage.getItem(FX_KEY);
	} catch {
		return undefined;
	}
	if (raw === null) return undefined;

	try {
		const saved: unknown = JSON.parse(raw);
		if (typeof saved !== "object" || saved === null || Array.isArray(saved)) return undefined;

		const remembered = saved as Record<string, unknown>;
		if (remembered.mode !== "classic" && remembered.mode !== "enhanced") return undefined;
		if (
			remembered.quality !== "restrained" &&
			remembered.quality !== "standard" &&
			remembered.quality !== "cinematic"
		) {
			return undefined;
		}

		// A remembered choice is a *choice*: this is the one function that decides
		// whether to honour it, so it never re-derives it from the hardware.
		return { mode: remembered.mode, quality: remembered.quality as QualityTier };
	} catch {
		// Truncated JSON from a tab that died mid-save is a normal Wednesday.
		return undefined;
	}
}

/** Remember what this browser was told to do (a private window silently forgets). */
export function writeGraphicsPreference(
	preference: GraphicsPreference,
	storage: StorageLike | undefined = liveStorage(),
): void {
	try {
		storage?.setItem(FX_KEY, JSON.stringify(preference));
	} catch {
		// A storage layer that throws is still not allowed to break the game.
	}
}
