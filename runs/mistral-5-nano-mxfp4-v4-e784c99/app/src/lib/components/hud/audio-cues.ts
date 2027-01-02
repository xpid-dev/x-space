import { sfx } from "$lib/audio/sfx";
import type { EconomyEvent, MovementEvent } from "$lib/engine/types";

export function playDiceAudio(): void {
	sfx.unlock();
	sfx.dice();
}

export function playStepAudio(index: number): void {
	sfx.step(index);
}

export function playMovementAudio(event: MovementEvent): void {
	switch (event.type) {
		case "earth-grant":
			sfx.credits();
			break;
		case "wormhole-enter":
			sfx.warp();
			break;
		case "black-hole-capture":
			sfx.blackHole();
			break;
		case "wormhole-warp":
		case "black-hole-trapped":
		case "black-hole-escape":
		case "fuel-paid":
			break;
	}
}

export function playEconomyAudio(event: EconomyEvent): void {
	if (event.type === "property-purchased") sfx.credits();
	if (event.type === "upgrade-built") sfx.construction(event.tier === 4);
	if (event.type === "auction-started" || event.type === "auction-bid") sfx.auctionBid();
	if (event.type === "auction-won") sfx.auctionWin();
	if (event.type === "trade-offered") sfx.tradeOffer();
	if (event.type === "trade-completed") sfx.tradeAccept();
	if (event.type === "trade-declined") sfx.tradeDecline();
}
