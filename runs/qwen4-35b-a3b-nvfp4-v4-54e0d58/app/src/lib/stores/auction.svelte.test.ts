import { describe, expect, it } from "vitest";
import { openAuction } from "$lib/engine/auction";
import type { GameConfig, PlayerConfig } from "$lib/engine/types";
import { DEFAULT_MODIFIERS } from "$lib/engine/types";
import { auction } from "./auction.svelte";
import { game } from "./game.svelte";

/**
 * REV-4 regression pin (Milestone 7 round 1 code review): the auction feed's
 * lifecycle is the auction INSTANCE, not the space index. beginAuction() used
 * to reset only when the space differed, so a fresh match — the store is a
 * module singleton that game.start()/quitToSetup() never cleared —
 * re-auctioning the same space rendered the previous match's bid rows before
 * any bid existed in the new one.
 *
 * These tests mirror the AuctionDialog effect's exact contract: syncFeed()
 * calls beginAuction() while game.auction is live and endAuction() the moment
 * it goes null. The full component wiring (effect + onDestroy) is pinned
 * E2E-side by the auctions.spec "fresh match never inherits" test.
 */

const SEATS: readonly PlayerConfig[] = [
	{ name: "Nova", colorIndex: 0, iconIndex: 0, controller: "human", aiProfile: "conservative" },
	{ name: "Orion", colorIndex: 1, iconIndex: 1, controller: "human", aiProfile: "conservative" },
];

function config(): GameConfig {
	return { players: SEATS, modifiers: { ...DEFAULT_MODIFIERS } };
}

function engineState() {
	const state = game.state;
	if (!state) throw new Error("no game state");
	return state;
}

/** Mirror the dialog effect: track the live auction, untrack when it closes. */
function syncFeed(): void {
	const live = game.auction;
	if (!live) {
		auction.endAuction();
		return;
	}
	auction.beginAuction(live.spaceIndex);
}

/** p1 passes on Venus (space 2, 100 cr → opening bid 10); rotation opens [p2, p1]. */
function passOnVenus(): void {
	game.commit(openAuction(engineState(), 2, "p1"));
	syncFeed();
}

describe("auction feed lifecycle", () => {
	it("accumulates bids within one auction; repeated beginAuction calls never clear it", () => {
		game.start(config());
		syncFeed(); // component mount: no auction yet
		passOnVenus();
		expect(auction.history).toEqual([]);

		auction.bid(30); // p2 (cursor) bids
		syncFeed(); // the effect re-runs on every committed bid
		expect(auction.history).toEqual([{ playerId: "p2", amount: 30 }]);

		auction.drop(); // p1 drops → p2 wins Venus at 30
		syncFeed();
		expect(game.auction).toBeNull();
		expect(game.state?.ownership["2"]?.ownerId).toBe("p2");
		// Rows survive the close for the exit animation...
		expect(auction.history).toEqual([{ playerId: "p2", amount: 30 }]);
	});

	it("a fresh match re-auctioning the same space starts from an empty feed", () => {
		game.start(config());
		syncFeed();
		passOnVenus();
		auction.bid(30);
		syncFeed();
		auction.drop(); // p2 wins Venus at 30 — match 1 leaves rows behind
		syncFeed();
		expect(auction.history).toEqual([{ playerId: "p2", amount: 30 }]);

		// Fresh match: Venus is unowned again; match 1's rows must not leak in.
		game.start(config());
		syncFeed();
		passOnVenus();
		expect(auction.history).toEqual([]);

		auction.bid(20);
		syncFeed();
		expect(auction.history).toEqual([{ playerId: "p2", amount: 20 }]);
	});
});
