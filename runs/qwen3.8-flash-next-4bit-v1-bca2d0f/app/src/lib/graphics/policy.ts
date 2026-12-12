/**
 * Display policy: what this machine reported, and what the visual layer may spend
 * because of it.
 *
 * `docs/ENGINEERING.md` is blunt that pricing and multipliers must live in one module
 * the UI can query, and that module may not know what `window` is. `reduced motion`
 * is therefore never a boolean a component gets to read, and `4` is never a magic
 * number in a `hardwareConcurrency` check: this file holds the thresholds,
 * `adapters.ts` reports the facts, and the components only ever ask a question.
 */

/** The Graphics Mode the settings toggle offers. */
export type GraphicsMode = "classic" | "enhanced";

/** How much of the backdrop this machine is allowed to spend, and how quietly. */
export type QualityTier = "restrained" | "standard" | "cinematic";

/** Which 3D back end a `canvas` context was handed out by, if it was. */
export type RendererKind = "none" | "webgl" | "webgl2";

/**
 * What the platform reported. Every field can be withheld — a phone keeps
 * `deviceMemory` quiet, and a hardened desktop can deny the whole `webgl` answer — so
 * "the browser would not say" is an answer of its own, and never a hint of weakness.
 */
export interface DisplayEvidence {
	/** The `prefers-reduced-motion: reduce` media query. */
	readonly reducedMotion: boolean;
	/** `navigator.hardwareConcurrency` (`0` = the browser would not say). */
	readonly cores: number;
	/** Reported system memory in GiB, or `0` when the browser would not say. */
	readonly memoryGb: number;
	/** A 2D `canvas` context was handed out by `getContext("2d")`. */
	readonly canvas2d: boolean;
	/** A 3D context was handed out by `getContext("webgl2")` or `("webgl")`. */
	readonly webgl: RendererKind;
	/** The 2D context reports `memoryType: "cpu"` (a software rasteriser). */
	readonly swiftShader: boolean;
	/** A real display, rather than a headless test renderer or a software raster. */
	readonly hardware: boolean;
	/** Frames per second the paint loop measured, or `null` while it measured nothing. */
	readonly frameRate: number | null;
	/** Device pixels per CSS pixel (a 4K tablet reports 2, a phone 3). */
	readonly pixelRatio: number;
}

/** What one (mode, tier) pair adds up to on a machine that reports `evidence`. */
export interface VisualProfile {
	readonly mode: GraphicsMode;
	readonly tier: QualityTier;
	/** `webgl2`/`webgl` when a hardware 3D context exists, otherwise `canvas2d`. */
	readonly renderer: "none" | "canvas2d" | "webgl" | "webgl2";
	/** `0` = no canvas at all, `1` = one backdrop canvas, `2` = canvas + effects strip. */
	readonly layers: number;
	/** Parallax depth layers (and therefore the number of star fields). */
	readonly depth: number;
	/** Stars painted *before* the depth layers are applied. */
	readonly stars: number;
	/** Device pixels per CSS pixel, already floored and capped at 2. */
	readonly pixelRatio: number;
	/** Heavy effects (the trail, the flash, the well, the markers) are allowed. */
	readonly effects: boolean;
	/** How opaque the backdrop is painted (a `restrained` void is a *hint*). */
	readonly paint: number;
	/** How long a ship may spend crossing the board, in milliseconds. */
	readonly flightMs: number;
	/** How long one *leg* of that flight may take, in milliseconds. */
	readonly legMs: number;
	/** The one-off fade-in that opens a flight, or `0` when there is none. */
	readonly liftOffMs: number;
}

/** Below this many *reported* logic cores a device is treated as low power. */
export const LOW_POWER_CORES = 4;

/** Below this many *reported* gigabytes of RAM a device is treated as low power. */
export const LOW_POWER_MEMORY_GB = 4;

/** Below this many measured frames per second a display is not smooth. */
export const SMOOTH_DISPLAY_FPS = 55;

/** How many marker hops one flight may animate (the same cap `sfx.ts` caps at). */
export const MAX_TRACK_STEPS = 10;

/** The whole crossing, however far it flies, is never allowed to take longer. */
export const FLIGHT_MAX_MS = 820;

/** One *leg* of that crossing, flown at full speed (before the cap and the floor). */
export const FLIGHT_LEG_MS = 130;

/** The one-off fade-in that opens a flight (a *restrained* platform is handed `0`). */
export const LIFT_OFF_MS = 60;

/** A `DisplayEvidence` with nothing to go on, for a platform that reports nothing. */
export const BLIND_DISPLAY: DisplayEvidence = {
	reducedMotion: false,
	cores: 0,
	memoryGb: 0,
	canvas2d: false,
	webgl: "none",
	swiftShader: false,
	hardware: false,
	frameRate: null,
	pixelRatio: 1,
};

/** Turn whatever a platform probe reported into a complete `DisplayEvidence`. */
export function readDisplayEvidence(probe: Partial<DisplayEvidence> = {}): DisplayEvidence {
	return {
		reducedMotion: probe.reducedMotion === true,
		// A browser that reports 72 cores *and* no memory hint has not told us it is
		// weak, it has told us it is hardened: only a plausible core count is trusted.
		cores: trusted(probe.cores, 1, 16) ?? 0,
		memoryGb: trusted(probe.memoryGb, 0.5, 64) ?? 0,
		canvas2d: probe.canvas2d === true,
		webgl: probe.webgl === "webgl" || probe.webgl === "webgl2" ? probe.webgl : "none",
		swiftShader: probe.swiftShader === true,
		hardware: probe.hardware === true,
		frameRate:
			typeof probe.frameRate === "number" && Number.isFinite(probe.frameRate) && probe.frameRate > 0
				? Math.round(probe.frameRate)
				: null,
		pixelRatio: trusted(probe.pixelRatio, 0.5, 8) ?? 1,
	};
}

/** The one shape that answers three different questions at once. */
function trusted(value: unknown, low: number, high: number): number | undefined {
	return typeof value === "number" && Number.isFinite(value) && value >= low && value <= high
		? value
		: undefined;
}

/** What a machine that reports nothing at all is allowed to do. */
export function isLowPower(evidence: DisplayEvidence): boolean {
	const fewCores = evidence.cores > 0 && evidence.cores < LOW_POWER_CORES;
	const littleMemory = evidence.memoryGb > 0 && evidence.memoryGb < LOW_POWER_MEMORY_GB;

	return fewCores || littleMemory;
}

/** True when the display kept up with a smooth refresh rate while it was watched. */
export function isSmoothDisplay(evidence: DisplayEvidence): boolean {
	// A platform that reports no frame rate has not failed the test, it has never
	// taken it: only a *measured* stall counts as evidence either way.
	return evidence.frameRate === null || evidence.frameRate > SMOOTH_DISPLAY_FPS;
}

/**
 * The tier a fresh browser starts on. Three facts decide it, in this order:
 *
 * 1. `prefers-reduced-motion` — the visitor has *asked* for less movement, so the
 *    mode stays `Classic HUD` and the little paint that is left stays quiet;
 * 2. a platform that cannot paint a `canvas` at all — or hands out a software
 *    rasteriser, or runs on four weak cores, or visibly stutters at 60 Hz — also
 *    stays on `Classic HUD`, with a quiet static backdrop on the weak renderer when
 *    one exists;
 * 3. everything else gets the full `Enhanced Visuals` treatment, on its own tier.
 *
 * A remembered choice is handed back untouched, which is what stops this function
 * from ever overriding the player's own switch.
 */
export function detectQualityTier(evidence: DisplayEvidence): QualityTier {
	if (evidence.reducedMotion) return "restrained";
	if (!evidence.canvas2d) return "restrained";
	if (evidence.swiftShader || !evidence.hardware || isLowPower(evidence)) return "standard";
	// 45 Hz is not a panel that wants to be fed 60 repaints a second, whether or not
	// it has eight cores and 16 GiB of RAM while reporting it.
	return isSmoothDisplay(evidence) ? "cinematic" : "standard";
}

/** Resolve a remembered tier against what this machine actually reports. */
export function resolveQualityTier(requested: QualityTier, evidence: DisplayEvidence): QualityTier {
	// A remembered `restrained` is a *choice* (the player turned animations off), so
	// it is honoured even on a machine that could draw more.
	if (requested === "restrained") return "restrained";
	if (evidence.reducedMotion || !evidence.canvas2d) return "restrained";
	if (requested === "standard") return "standard";

	return detectQualityTier(evidence) === "standard" ? "standard" : "cinematic";
}

/**
 * What a (mode, machine) pair is allowed to spend GPU on, and for how long.
 *
 * `restrained` means "the backdrop is a *painting*, not a light show": one canvas, no
 * drift, no pulse, no effects — which is exactly what a visitor who asked for reduced
 * motion gets, and what a four-core tablet gets anyway.
 */
export function visualProfile(
	mode: GraphicsMode,
	tier: QualityTier,
	evidence: DisplayEvidence,
): VisualProfile {
	if (mode === "classic") {
		// The fallback the brief asks for: no canvas, no animation, and no cost.
		return {
			mode: "classic",
			tier,
			renderer: "none",
			layers: 0,
			depth: 0,
			stars: 0,
			pixelRatio: 1,
			paint: 0,
			effects: false,
			flightMs: 0,
			legMs: 0,
			liftOffMs: 0,
		};
	}

	if (tier === "restrained") {
		return {
			mode: "enhanced",
			tier: "restrained",
			renderer: "canvas2d",
			layers: 1,
			depth: 1,
			stars: 28,
			pixelRatio: Math.min(evidence.pixelRatio, 1.5),
			paint: 0.1,
			effects: false,
			flightMs: 0,
			legMs: 0,
			liftOffMs: 0,
		};
	}

	return tier === "standard"
		? {
				mode: "enhanced",
				tier: "standard",
				renderer: evidence.webgl === "none" ? "canvas2d" : evidence.webgl,
				layers: 1,
				depth: 2,
				stars: 44,
				pixelRatio: Math.min(evidence.pixelRatio, 2),
				paint: 0.85,
				effects: true,
				flightMs: 760,
				legMs: 110,
				liftOffMs: 40,
			}
		: {
				mode: "enhanced",
				tier: "cinematic",
				renderer: evidence.webgl === "none" ? "canvas2d" : evidence.webgl,
				layers: 1,
				depth: 3,
				stars: 68,
				pixelRatio: Math.min(evidence.pixelRatio, 2),
				paint: 1,
				effects: true,
				flightMs: FLIGHT_MAX_MS,
				legMs: FLIGHT_LEG_MS,
				liftOffMs: LIFT_OFF_MS,
			};
}

/** `true` when heavy effects are allowed for this (mode, tier) pair. */
export function effectsEnabled(
	mode: GraphicsMode,
	tier: QualityTier,
	evidence: DisplayEvidence,
): boolean {
	return visualProfile(mode, tier, evidence).effects;
}

/** What the settings screen prints beside the Graphics Mode toggle. */
export function qualityLabel(tier: QualityTier): string {
	return tier === "restrained" ? "Enhanced Visuals (reduced motion)" : `Enhanced Visuals (${tier})`;
}

/** What a mode is called on screen. */
export function modeLabel(mode: GraphicsMode): string {
	return mode === "enhanced" ? "Enhanced Visuals" : "Classic HUD";
}
