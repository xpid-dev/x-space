import { describe, expect, it } from "vitest";
import { auctionOpenBid } from "$lib/engine/auction";
import { getSpace } from "$lib/engine/board";
import type { GameEvent } from "$lib/engine/events";
import { describeEvent } from "$lib/stores/log";

/**
 * REV-2 regression (M7 round 1): the auction-opened activity log reconstructed
 * the list price as `minBid * 10`, but `auctionOpenBid` floors the opening bid
 * at AUCTION_MIN_INCREMENT (10). The two sub-100 CR worlds therefore logged a
 * factually wrong price: Mercury (list 60) and Venus (list 80) both open at
 * minBid 10 and rendered "list 100 CR". The fix carries the true `listPrice`
 * on the auction-opened event and renders it directly — the log must never
 * re-derive price from minBid. These pins assert the rendered line against the
 * board's real prices for both the broken (sub-100) and already-correct cases.
 */

const nameOf = (id: number) => `Player ${id + 1}`;

/** Builds the event exactly as `openAuction` emits it, from the board's price. */
function openedEvent(spaceIndex: number): GameEvent {
	const space = getSpace(spaceIndex);
	if (space.kind !== "property" && space.kind !== "galaxy") {
		throw new Error(`space ${spaceIndex} is not an auctionable world`);
	}
	return {
		kind: "auction-opened",
		playerId: 0,
		spaceIndex,
		minBid: auctionOpenBid(space.price),
		listPrice: space.price,
	};
}

describe("describeEvent — auction-opened list price", () => {
	it("reports the board's true list price for sub-100 CR worlds (Mercury, Venus)", () => {
		// The old `minBid * 10` reconstruction logged "list 100 CR" for both.
		const mercury = describeEvent(openedEvent(1), nameOf);
		expect(mercury).toBe("Orbital Auction — Mercury (list 60 CR) opens at 10 CR");
		expect(mercury).not.toContain("list 100");

		const venus = describeEvent(openedEvent(2), nameOf);
		expect(venus).toBe("Orbital Auction — Venus (list 80 CR) opens at 10 CR");
		expect(venus).not.toContain("list 100");
	});

	it("keeps the correct line for a 100 CR world (Mars)", () => {
		// minBid*10 happened to be right here — pin it so the fix can't regress it.
		const mars = describeEvent(openedEvent(5), nameOf);
		expect(mars).toBe("Orbital Auction — Mars (list 100 CR) opens at 10 CR");
	});
});
