export type GraphicsMode = "classic" | "enhanced";

export interface CapabilitySnapshot {
	reducedMotion: boolean;
	hardwareConcurrency: number | null;
	webgl: boolean;
	canvas2d: boolean;
}

/**
 * Pick a sensible default. Reduced motion always wins. Otherwise Enhanced
 * needs Canvas 2D (the starfield is 2D-only) and a non-tiny core count.
 * Unknown (null) or 0 concurrency is not a blocker; WebGL is probed for
 * diagnostics only and does not gate the 2D starfield.
 */
export function decideDefault(cap: CapabilitySnapshot): GraphicsMode {
	if (cap.reducedMotion) return "classic";
	if (!cap.canvas2d) return "classic";
	if (
		cap.hardwareConcurrency !== null &&
		cap.hardwareConcurrency > 0 &&
		cap.hardwareConcurrency < 2
	)
		return "classic";
	return "enhanced";
}

/** Subscribe to reduced-motion changes; returns an unregister function. */
export function watchReducedMotion(onChange: (matches: boolean) => void): () => void {
	if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
	const query = window.matchMedia("(prefers-reduced-motion: reduce)");
	const handler = (e: MediaQueryListEvent): void => onChange(e.matches);
	query.addEventListener("change", handler);
	return () => query.removeEventListener("change", handler);
}

/** Probe the browser. Every probe is guarded; failure degrades to classic. */
export function detectCapabilities(): CapabilitySnapshot {
	const reducedMotion =
		typeof window !== "undefined" && typeof window.matchMedia === "function"
			? window.matchMedia("(prefers-reduced-motion: reduce)").matches
			: false;
	const hc =
		typeof navigator !== "undefined" && typeof navigator.hardwareConcurrency === "number"
			? navigator.hardwareConcurrency
			: null;
	let webgl = false;
	let canvas2d = false;
	try {
		if (typeof document !== "undefined") {
			const probe = document.createElement("canvas");
			canvas2d = probe.getContext("2d") !== null;
			webgl = probe.getContext("webgl") !== null || probe.getContext("webgl2") !== null;
		}
	} catch {
		webgl = false;
		canvas2d = false;
	}
	return { reducedMotion, hardwareConcurrency: hc, webgl, canvas2d };
}
