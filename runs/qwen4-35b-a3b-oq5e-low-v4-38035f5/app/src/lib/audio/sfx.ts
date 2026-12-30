/**
 * M4 — zero-asset synthesized SFX palette (docs/DESIGN-BRIEF.md §7).
 *
 * M8 decomposition: this module owns the AudioContext singleton lifecycle, mute
 * state, and cue dispatch only; the voice builders and per-cue node graphs live
 * in ./voices (pure functions over an injected context + master bus).
 *
 * The context is created lazily on the first cue (autoplay policy: first
 * roll/toggle is a user gesture) and resumed if suspended.
 *
 * Reduced motion does NOT mute audio — sound is not motion (deliberate M4 call).
 * Mute is owned by the game store (persisted via persistence.ts) and pushed in with
 * `setMuted`; `play` no-ops while muted, so no AudioContext is even built.
 */

import { playCue, type SfxName } from "./voices";

export type { SfxName };

declare global {
	interface Window {
		/** Legacy Safari exposes the prefixed constructor; absent ⇒ cues stay silent. */
		webkitAudioContext?: typeof AudioContext;
	}
}

/** Master output ceiling — keeps overlapping cues gentle on the mix. */
const MASTER_GAIN = 0.32;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;

function ensureContext(): AudioContext | null {
	if (typeof window === "undefined") {
		return null;
	}
	if (ctx === null) {
		// Constructor lookup is typed optional: very old Safari only exposes the
		// webkit-prefixed one. A missing constructor at runtime throws on `new`,
		// which degrades cues to silence instead of crashing the turn.
		const Ctor = window.webkitAudioContext ?? window.AudioContext;
		try {
			ctx = new Ctor();
		} catch {
			return null;
		}
		master = ctx.createGain();
		master.gain.value = MASTER_GAIN;
		master.connect(ctx.destination);
	}
	if (ctx.state === "suspended") {
		void ctx.resume();
	}
	return ctx;
}

/** Push the store's persisted mute preference into the synth (no context built). */
export function setMuted(value: boolean): void {
	muted = value;
}

/** Fire a cue. No-ops while muted or when Web Audio is unavailable. */
export function play(name: SfxName, stepIndex = 0): void {
	if (muted) {
		return;
	}
	const context = ensureContext();
	if (context === null || master === null) {
		return;
	}
	// Capture the (non-null) master bus so the voice builder keeps the narrowing.
	playCue(context, master, name, stepIndex);
}
