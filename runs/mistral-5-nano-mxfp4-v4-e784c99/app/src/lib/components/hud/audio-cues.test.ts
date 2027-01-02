import { afterEach, describe, expect, it, vi } from "vitest";
import { sfx } from "$lib/audio/sfx";
import { playEconomyAudio } from "./audio-cues";

afterEach(() => vi.restoreAllMocks());

describe("deal audio cues", () => {
	it("routes each auction and trade event to one synthesized cue", () => {
		const bid = vi.spyOn(sfx, "auctionBid").mockImplementation(() => {});
		const win = vi.spyOn(sfx, "auctionWin").mockImplementation(() => {});
		const offer = vi.spyOn(sfx, "tradeOffer").mockImplementation(() => {});
		const accept = vi.spyOn(sfx, "tradeAccept").mockImplementation(() => {});
		const decline = vi.spyOn(sfx, "tradeDecline").mockImplementation(() => {});
		playEconomyAudio({ type: "auction-started", playerId: 0, space: 2, reason: "passed" });
		playEconomyAudio({ type: "auction-bid", playerId: 1, space: 2, amount: 10 });
		playEconomyAudio({ type: "auction-won", playerId: 1, space: 2, price: 10 });
		playEconomyAudio({
			type: "trade-offered",
			playerId: 0,
			recipientId: 1,
			give: [{ kind: "credits", amount: 100 }],
			receive: [{ kind: "sector", space: 2 }],
		});
		playEconomyAudio({
			type: "trade-completed",
			playerId: 0,
			recipientId: 1,
			give: [{ kind: "credits", amount: 100 }],
			receive: [{ kind: "sector", space: 2 }],
		});
		playEconomyAudio({ type: "trade-declined", playerId: 0, recipientId: 1 });
		expect(bid).toHaveBeenCalledTimes(2);
		expect(win).toHaveBeenCalledTimes(1);
		expect(offer).toHaveBeenCalledTimes(1);
		expect(accept).toHaveBeenCalledTimes(1);
		expect(decline).toHaveBeenCalledTimes(1);
	});

	it("does not emit a deal cue for an auction drop or all-pass", () => {
		const bid = vi.spyOn(sfx, "auctionBid").mockImplementation(() => {});
		const win = vi.spyOn(sfx, "auctionWin").mockImplementation(() => {});
		playEconomyAudio({ type: "auction-drop", playerId: 1, space: 2 });
		playEconomyAudio({ type: "auction-all-pass", playerId: 0, space: 2 });
		expect(bid).not.toHaveBeenCalled();
		expect(win).not.toHaveBeenCalled();
	});
});
