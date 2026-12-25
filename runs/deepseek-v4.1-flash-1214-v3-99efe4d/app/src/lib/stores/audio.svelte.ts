import { isMuted, setMuted } from "$lib/audio/sfx";

class AudioStore {
	muted = $state(isMuted());

	toggle(): void {
		const next = !this.muted;
		this.muted = next;
		setMuted(next);
	}

	set(value: boolean): void {
		this.muted = value;
		setMuted(value);
	}

	sync(): void {
		this.muted = isMuted();
	}
}

export const audioStore = new AudioStore();
