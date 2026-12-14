import { isAudioMuted, playCreditChime, setAudioMuted } from "$lib/audio/sfx";

class AudioStore {
	muted = $state(isAudioMuted());

	toggle(): void {
		this.setMuted(!this.muted);
	}

	setMuted(next: boolean): void {
		this.muted = next;
		setAudioMuted(next);
		if (!next) playCreditChime();
	}
}

export const audioStore = new AudioStore();
