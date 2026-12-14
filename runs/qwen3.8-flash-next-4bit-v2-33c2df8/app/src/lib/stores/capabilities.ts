/**
 * Device capability detection for the optional Enhanced Visuals layer (Milestone 5).
 *
 * `detectGraphicsMode` is PURE (plain data in → mode out) so the headless Vitest
 * suite can drive the whole decision table with synthetic devices, while the
 * thin `probeDeviceCapabilities` glue below it reads the real platform signals.
 * Keeping the rule function pure means the "sensible default" logic is
 * verifiable on any machine — no canvas or matchMedia required.
 */

/** The two rendering tiers offered in the display settings. */
export type GraphicsMode = "classic" | "enhanced";

/** What a device reports about itself (zeros = "the platform won't tell us"). */
export interface DeviceCapabilities {
	/** True while `prefers-reduced-motion: reduce` is in effect (OS or emulated). */
	readonly reducedMotion: boolean;
	/** Logical CPU cores, or 0 when the browser hides the hint. */
	readonly hardwareConcurrency: number;
	/** Device RAM in GiB, or 0 when the browser hides the hint (most desktops). */
	readonly deviceMemory: number;
	/** True when a Canvas 2D context can actually be created. */
	readonly canvas2d: boolean;
	/** True when any WebGL context can be created (informational — the backdrop renders on Canvas 2D). */
	readonly webgl: boolean;
}

/**
 * Pick the default Graphics Mode for a device:
 * - Reduced motion always wins → Classic HUD (and keeps heavy animation off while set).
 * - No working Canvas 2D backend → Classic HUD (the backdrop has nothing to draw on).
 * - Two cores or fewer / under 4 GiB RAM → treated as a low-power device → Classic HUD.
 * - Unknown `deviceMemory`/`hardwareConcurrency` hints (0) never demote a device.
 */
export function detectGraphicsMode(caps: DeviceCapabilities): GraphicsMode {
	if (caps.reducedMotion) return "classic";
	if (!caps.canvas2d) return "classic";
	if (caps.hardwareConcurrency > 0 && caps.hardwareConcurrency <= 2) return "classic";
	if (caps.deviceMemory > 0 && caps.deviceMemory < 4) return "classic";
	return "enhanced";
}

/** True when the device reads as low-power (fewer cores / RAM budget than a modern laptop). */
export function isLowPower(caps: DeviceCapabilities): boolean {
	return (
		(caps.hardwareConcurrency > 0 && caps.hardwareConcurrency <= 2) ||
		(caps.deviceMemory > 0 && caps.deviceMemory < 4)
	);
}

/**
 * Read the real platform's capability signals. Pure glue — outside a browser
 * (unit tests, SvelteKit prerender on Node) it degrades to an all-unknown
 * device, which `detectGraphicsMode` resolves to Classic HUD instead of throwing.
 */
export function probeDeviceCapabilities(): DeviceCapabilities {
	if (typeof window === "undefined" || typeof document === "undefined") {
		return {
			reducedMotion: false,
			hardwareConcurrency: 0,
			deviceMemory: 0,
			canvas2d: false,
			webgl: false,
		};
	}
	try {
		const probe = document.createElement("canvas");
		const canvas2d = probe.getContext("2d") !== null;
		const webgl = probe.getContext("webgl2") !== null || probe.getContext("webgl") !== null;
		const memory = (navigator as { deviceMemory?: number }).deviceMemory;
		return {
			reducedMotion:
				typeof window.matchMedia === "function" &&
				window.matchMedia("(prefers-reduced-motion: reduce)").matches,
			hardwareConcurrency: navigator.hardwareConcurrency ?? 0,
			deviceMemory: typeof memory === "number" ? memory : 0,
			canvas2d,
			webgl,
		};
	} catch {
		// A locked-down browser must land on the quiet Classic HUD, never crash the app.
		return {
			reducedMotion: false,
			hardwareConcurrency: 0,
			deviceMemory: 0,
			canvas2d: false,
			webgl: false,
		};
	}
}
