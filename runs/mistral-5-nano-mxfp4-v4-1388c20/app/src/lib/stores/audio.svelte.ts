import { SfxPlayer } from "$lib/audio/sfx";
import type { ControllerTransition } from "./game.svelte";
import { loadSettings, type SettingsStorage, updateSettings } from "./settings";

export class AudioController {
	constructor(private readonly storage?: SettingsStorage) {}
	readonly player = new SfxPlayer();
	muted = $state(false);
	private initialized = false;

	init(): void {
		if (this.initialized) return;
		this.initialized = true;
		const settings = loadSettings(this.storage);
		this.muted = settings.muted;
		this.player.setMuted(settings.muted);
	}

	unlock(): void {
		this.player.unlock();
	}

	toggle(): void {
		this.init();
		const muted = !this.muted;
		this.muted = muted;
		this.player.setMuted(muted);
		updateSettings({ muted }, this.storage);
	}

	handleTransition({ previous, next, action }: ControllerTransition): void {
		this.unlock();
		if (!previous) return;
		const previousPlayer = previous.players[previous.currentPlayerIndex];
		const nextPlayer = next.players.find((player) => player.id === previousPlayer?.id);
		if (!previousPlayer || !nextPlayer) return;
		const moved = previousPlayer.position !== nextPlayer.position;
		const warped = moved && (nextPlayer.position === 7 || nextPlayer.position === 21);
		const trapped = nextPlayer.inBlackHole || next.phase.status === "black-hole-payment";
		if (action === "roll") this.player.play("dice");
		if (action === "auction-bid") this.player.play("auction-bid");
		if (action === "trade-accept") this.player.play("trade-accept");
		if (action === "trade-decline") this.player.play("trade-decline");
		if (previous.phase.status === "auction" && next.phase.status === "awaiting-end") {
			const spaceIndex = previous.phase.spaceIndex;
			const before = previous.assets.find((asset) => asset.spaceIndex === spaceIndex);
			const after = next.assets.find((asset) => asset.spaceIndex === spaceIndex);
			if (before?.ownerId === null && after?.ownerId != null) this.player.play("auction-win");
		}
		if (trapped && action !== "end-turn" && action !== "bankrupt") {
			this.player.play("rumble");
		} else if (warped) {
			this.player.play("warp");
		} else if (moved && action !== "end-turn" && action !== "bankrupt") {
			this.player.play("step");
		}
		const creditsGained = next.players.some((player) => {
			const before = previous.players.find((candidate) => candidate.id === player.id);
			return before !== undefined && player.credits > before.credits;
		});
		if (creditsGained && action !== "trade-accept") this.player.play("credits");
		const built = next.assets.some((asset) => {
			const before = previous.assets.find((candidate) => candidate.spaceIndex === asset.spaceIndex);
			return before !== undefined && asset.tier > before.tier;
		});
		if (built) this.player.play("outpost");
	}

	dispose(): Promise<void> {
		this.initialized = false;
		return this.player.dispose();
	}
}

export const audio = new AudioController();
