import { isMuted, setMuted as writeMuted } from "$lib/audio/sfx";

/**
 * Reactive mute state for the persistent Mute/Unmute toggle.
 * Stores the flag through the sfx module so it persists across reloads.
 */
class AudioStore {
	muted = $state<boolean>(isMuted());

	toggleMuted(): void {
		this.muted = !this.muted;
		writeMuted(this.muted);
	}
}

export const audioStore = new AudioStore();
