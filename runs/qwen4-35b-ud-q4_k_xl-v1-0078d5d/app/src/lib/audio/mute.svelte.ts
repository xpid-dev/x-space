/**
 * Persistent Mute / Unmute preference (Svelte 5 runes store).
 * The flag lives in localStorage so the toggle survives reloads, and is
 * mirrored into the audio synthesis layer via `setSfxMuted`.
 */

import { isSfxMuted, primeAudio, setSfxMuted } from "./sfx";

const MUTE_KEY = "space-monopoly:muted";

function readStoredMute(): boolean {
	try {
		return window.localStorage.getItem(MUTE_KEY) === "1";
	} catch {
		return false;
	}
}

function writeStoredMute(value: boolean): void {
	try {
		window.localStorage.setItem(MUTE_KEY, value ? "1" : "0");
	} catch {
		// Storage unavailable — the in-memory flag still applies.
	}
}

const storedMute = readStoredMute();
let muted = $state(storedMute);

// Mirror the persisted preference into the synth on module load.
setSfxMuted(storedMute);

/** True while all sound effects are silenced. */
export function isMuted(): boolean {
	return muted;
}

/** True from the synth layer (kept in sync; used by tests/debug). */
export function synthIsMuted(): boolean {
	return isSfxMuted();
}

/** Set the mute preference explicitly and persist it. */
export function setMuted(value: boolean): void {
	muted = value;
	setSfxMuted(value);
	writeStoredMute(value);
}

/** Flip the Mute / Unmute toggle. */
export function toggleMuted(): void {
	setMuted(!muted);
}

/**
 * Called from the first user gesture: primes the AudioContext (browsers
 * require a gesture before audio can start) without un-muting anything.
 */
export function primeAudioFromGesture(): void {
	primeAudio();
}
