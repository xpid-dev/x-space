/**
 * Small runtime registry used for resource-cleanup assertions.
 * Production code updates it passively; Playwright reads it via the typed
 * `window.__spaceTest.getGraphicsDiagnostics` seam.
 */

export type GraphicsEffectKind = "warp" | "black-hole" | "earth-flyby";

export interface GraphicsDiagnosticsSnapshot {
	readonly backdropMounted: boolean;
	readonly backdropPaused: boolean;
	readonly backdropFrames: number;
	readonly activeRafLoops: number;
	readonly activeEffects: number;
	readonly lastEffect: GraphicsEffectKind | null;
	readonly totalEffects: number;
}

let backdropMounted = false;
let backdropPaused = false;
let backdropFrames = 0;
let activeRafLoops = 0;
let activeEffects = 0;
let lastEffect: GraphicsEffectKind | null = null;
let totalEffects = 0;

export function acquireRafLoop(): () => void {
	activeRafLoops += 1;
	let released = false;
	return () => {
		if (released) return;
		released = true;
		activeRafLoops = Math.max(0, activeRafLoops - 1);
	};
}

export function getActiveRafLoops(): number {
	return activeRafLoops;
}

export function setBackdropMounted(mounted: boolean): void {
	backdropMounted = mounted;
	if (!mounted) {
		backdropPaused = false;
		backdropFrames = 0;
	}
}

export function setBackdropPaused(paused: boolean): void {
	backdropPaused = paused;
}

export function recordBackdropFrame(): void {
	backdropFrames += 1;
}

export function setActiveEffects(count: number): void {
	activeEffects = Math.max(0, count);
}

export function recordGraphicsEffect(kind: GraphicsEffectKind): void {
	lastEffect = kind;
	totalEffects += 1;
}

/** Resets every counter. Test seam for deterministic unit tests. */
export function resetGraphicsDiagnostics(): void {
	backdropMounted = false;
	backdropPaused = false;
	backdropFrames = 0;
	activeRafLoops = 0;
	activeEffects = 0;
	lastEffect = null;
	totalEffects = 0;
}

export function getGraphicsDiagnostics(): GraphicsDiagnosticsSnapshot {
	return {
		backdropMounted,
		backdropPaused,
		backdropFrames,
		activeRafLoops,
		activeEffects,
		lastEffect,
		totalEffects,
	};
}
