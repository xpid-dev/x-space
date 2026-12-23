/**
 * Persistent mute preference (M4).
 *
 * A tiny Svelte 5 runes module: the HUD toggle flips it, `sfx.ts` reads it
 * before synthesizing anything, and the choice survives reloads via the
 * independent `x-space.mute` key (match saves never touch it).
 */
import { loadMuted, persistMuted } from "$lib/stores/persistence";

function readInitial(): boolean {
	if (typeof window === "undefined") return false;
	return loadMuted();
}

let muted = $state(readInitial());

export const muteStore = {
	/** Reactive mute flag — read during render so toggles re-render instantly. */
	get muted(): boolean {
		return muted;
	},
	/** Sets (and persists) the preference. */
	setMuted(value: boolean): void {
		muted = value;
		persistMuted(value);
	},
	/** Flips the preference. */
	toggle(): void {
		muteStore.setMuted(!muted);
	},
};
