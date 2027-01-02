import { describe, expect, it } from "vitest";
import source from "./CommandDeck.svelte?raw";
import standingsSource from "./Standings.svelte?raw";

// Regression for REV-1: declareBankruptcy() clears inBlackHole, so a bankrupt
// player's ELIMINATED badge must be keyed on `bankrupt` alone — nesting it
// inside an `inBlackHole` guard made it unreachable. No DOM test harness is
// configured, so pin the guard ordering in the component source instead.

describe("CommandDeck badges", () => {
	it("shows ELIMINATED for bankrupt players without requiring inBlackHole", () => {
		// Standings markup lives in Standings.svelte since M8.
		const bankruptIdx = standingsSource.indexOf("player.bankrupt");
		const trappedIdx = standingsSource.indexOf("player.inBlackHole");
		expect(bankruptIdx).toBeGreaterThan(-1);
		expect(trappedIdx).toBeGreaterThan(-1);
		expect(bankruptIdx).toBeLessThan(trappedIdx);
		expect(standingsSource).toContain(
			'{:else if player.bankrupt}\n\t\t\t\t\t<span class="badge-trap">ELIMINATED</span>\n\t\t\t\t{:else if player.inBlackHole}',
		);
	});

	it("renders CardDialog before a pending liquidation while awaitingCard", () => {
		// An unaffordable card leaves phase awaitingCard with a liquidation
		// queued; LiquidationDialog actions no-op outside awaitingLiquidation,
		// so the card branch must come first or the turn deadlocks.
		const cardIdx = source.indexOf('game?.phase === "awaitingCard"');
		const liquidationIdx = source.indexOf('pending?.kind === "liquidation"');
		expect(cardIdx).toBeGreaterThan(-1);
		expect(liquidationIdx).toBeGreaterThan(-1);
		expect(cardIdx).toBeLessThan(liquidationIdx);
		expect(source).toContain(
			'pending?.kind === "liquidation" && game?.phase === "awaitingLiquidation"',
		);
	});

	it("shows ELIMINATED for the active bankrupt player without requiring inBlackHole", () => {
		expect(source).toContain(
			'{:else if active.bankrupt}\n\t\t\t\t<span class="badge-trap">ELIMINATED</span>\n\t\t\t{:else if active.inBlackHole}',
		);
	});
});
