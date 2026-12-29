import type { MoveEvent } from "$lib/engine/types";
import { loadMuted, writeMuted } from "$lib/stores/persistence";
import { playSfx, type SfxName } from "./sfx";

/**
 * Sound store: the persistent mute preference (xspace-prefs) plus the
 * engine-event → cue mapping. Cues fire from the view layer (BoardScreen
 * watches game.events); muting is checked at play time, and the toggle
 * survives reloads through localStorage.
 */

/** Event types that get a cue; unmapped events (passed, sold, fuel-paid…) stay silent. */
const CUE_BY_EVENT: Partial<Record<MoveEvent["type"], SfxName>> = {
	rolled: "dice",
	moved: "step",
	warped: "warp",
	trapped: "rumble",
	"earth-grant": "credits",
	"rent-charged": "credits",
	"debt-settled": "credits",
	redeemed: "credits",
	purchased: "build",
	upgraded: "build",
	"debt-created": "alarm",
	takeover: "seize",
	bankrupt: "rumble",
	"auction-bid": "auction-bid",
	"auction-won": "auction-win",
	"trade-executed": "trade-accept",
	"game-over": "fanfare",
};

/** Max cues per transition: a busy move stays readable, never a wall of noise. */
const MAX_CUES_PER_TRANSITION = 2;

class SoundStore {
	muted = $state(loadMuted());

	toggleMuted(): void {
		this.muted = !this.muted;
		writeMuted(this.muted);
	}

	play(name: SfxName): void {
		if (!this.muted) playSfx(name);
	}

	/** Map a settled transition's events to cues: unique, event-ordered, capped. */
	playEvents(events: readonly MoveEvent[]): void {
		const cues: SfxName[] = [];
		for (const event of events) {
			const cue = CUE_BY_EVENT[event.type];
			if (cue === undefined || cues.includes(cue)) continue;
			if (cues.length >= MAX_CUES_PER_TRANSITION) break;
			cues.push(cue);
		}
		for (const cue of cues) this.play(cue);
	}
}

export const sound = new SoundStore();
