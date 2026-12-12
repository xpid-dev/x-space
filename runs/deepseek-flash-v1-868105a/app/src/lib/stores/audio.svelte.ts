import { sfx } from "$lib/audio/sfx";

/** Persisted mute preference; independent from the versioned save payload. */
export const AUDIO_MUTED_KEY = "x-space.audio.muted";

function readMuted(): boolean {
	if (typeof window === "undefined") return false;
	try {
		return window.localStorage.getItem(AUDIO_MUTED_KEY) === "true";
	} catch {
		return false;
	}
}

function writeMuted(muted: boolean): void {
	if (typeof window === "undefined") return;
	try {
		window.localStorage.setItem(AUDIO_MUTED_KEY, muted ? "true" : "false");
	} catch {
		// Ignore storage failures: mute still applies for this session.
	}
}

class AudioSession {
	muted = $state(readMuted());
	/** Tracks whether a user gesture has unlocked Web Audio. */
	unlocked = $state(false);

	constructor() {
		sfx.setMuted(this.muted);
	}

	/** Call from any trusted click/keypress so SFX are ready immediately. */
	unlock(): void {
		if (this.muted) return;
		sfx.unlock();
		this.unlocked = sfx.ready;
	}

	toggle(): void {
		this.setMuted(!this.muted);
		if (!this.muted) {
			// Give immediate audible feedback that sound is back on.
			sfx.unlock();
			sfx.play("credits");
			this.unlocked = true;
		}
	}

	setMuted(muted: boolean): void {
		this.muted = muted;
		sfx.setMuted(muted);
		writeMuted(muted);
	}
}

export const audioSession = new AudioSession();
