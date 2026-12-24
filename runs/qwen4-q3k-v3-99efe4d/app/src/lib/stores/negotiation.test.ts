import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aiActorId } from "$lib/engine/ai";
import type { TradeProposal } from "$lib/engine/types";
import { game } from "./game.svelte";
import {
	auctionBid,
	auctionDrop,
	proposeTrade,
	resolveTrade,
	tradeForm,
	withdrawTradeOffer,
} from "./negotiation.svelte";
import { loadSave, type StorageLike, writeSave } from "./persistence";

/**
 * Milestone 7 — store-level negotiation flows. The verbs live in
 * `negotiation.svelte.ts` and drive the store through its public commit seam;
 * these tests pin the turn-gating (auction / pending trade own the turn), the
 * bid→win resolution, the trade lifecycle (propose → accept/decline/withdraw),
 * and that both ride the v3 save for mid-dialog reloads.
 */

/** Mars = idx 5, price 100 → opening bid 10. */
const MARS = 5;

function fakeStorage(): StorageLike {
	const map = new Map<string, string>();
	return {
		getItem: (key) => map.get(key) ?? null,
		setItem: (key, value) => void map.set(key, value),
		removeItem: (key) => void map.delete(key),
	};
}

function storage(): StorageLike {
	return (globalThis as { localStorage: StorageLike }).localStorage;
}

/**
 * Puts P0 on an unclaimed Mars with dice already rolled, and fabricates the
 * buy prompt a landing would produce. Optional `otherCredits` bankrupts the
 * rivals (auction-cancel path).
 */
function landOnMars(otherCredits?: number): void {
	const s = game.state;
	if (s === null) throw new Error("match should be running");
	game.state = {
		...s,
		dice: [2, 3],
		players: s.players.map((p, i) =>
			i === 0
				? { ...p, position: MARS }
				: otherCredits !== undefined
					? { ...p, credits: otherCredits }
					: p,
		),
	};
	game.prompt = { kind: "buy", spaceIndex: MARS };
}

/** A well-formed proposal from P0 to P1 (override any term). */
function deal(overrides: Partial<TradeProposal> = {}): TradeProposal {
	return {
		proposerId: 0,
		recipientId: 1,
		creditsA: 0,
		creditsB: 0,
		spacesA: [],
		spacesB: [],
		thrusters: 0,
		...overrides,
	};
}

describe("Orbital Auctions at the store level (Milestone 7)", () => {
	beforeEach(() => {
		game.quit();
		vi.stubGlobal("localStorage", fakeStorage());
		tradeForm.open = false;
	});
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("passing on an unclaimed world opens an auction that owns the turn", () => {
		game.start(2);
		landOnMars();
		game.pass();

		const auction = game.state?.auction;
		expect(auction).not.toBeNull();
		expect(auction?.eligible).toEqual([0, 1]); // the passer is eligible (2P auctions exist)
		expect(auction?.minBid).toBe(10);
		// The auction blocks the turn verbs until it settles.
		expect(game.canRoll).toBe(false);
		expect(game.canEnd).toBe(false);
		expect(game.canTrade).toBe(false);
	});

	it("an auction with fewer than two solvent bidders cancels cleanly", () => {
		game.start(2);
		landOnMars(5); // rivals cannot cover the 10 CR opening bid
		game.pass();
		expect(game.state?.auction).toBeNull();
		// The pass still happened — the turn simply ends as before.
		expect(game.canEnd).toBe(true);
	});

	it("bidding escalates clockwise; the last standing pays their bid", () => {
		game.start(2);
		landOnMars();
		game.pass();
		const live = game.state;
		if (live === null) throw new Error("match should be running");
		// Pointer starts at P1 (clockwise after the passer).
		expect(aiActorId(live)).toBe(1);

		auctionBid(game, 1); // P1 opens at 10
		expect(game.state?.auction?.highBid).toBe(10);
		expect(game.state?.auction?.highBidderId).toBe(1);

		auctionBid(game, 0, 25); // P0 counters at 25 (custom amount)
		expect(game.state?.auction?.highBid).toBe(25);

		auctionDrop(game, 1); // P1 drops → P0 stands alone and wins
		expect(game.state?.auction).toBeNull();
		expect(game.state?.ownership[MARS]).toEqual({ ownerId: 0, upgrades: 0, mortgaged: false });
		expect(game.state?.players[0].credits).toBe(1500 - 25);
		expect(game.state?.players[1].credits).toBe(1500);
		// The turn is free again.
		expect(game.canEnd).toBe(true);
	});

	it("a sole survivor with zero bids leaves the world unowned", () => {
		game.start(3);
		landOnMars();
		game.pass();
		// Drop bidders clockwise until eligible shrinks to the passer.
		let guard = 0;
		while (guard++ < 6) {
			const s = game.state;
			if (s === null || s.auction === null) break;
			const actor = aiActorId(s);
			if (actor === null) break;
			auctionDrop(game, actor);
		}
		expect(game.state?.auction).toBeNull();
		expect(game.state?.ownership[MARS]).toBeUndefined();
		expect(game.canEnd).toBe(true);
	});

	it("a mid-auction reload resumes the live auction from the v3 save", () => {
		game.start(2);
		landOnMars();
		game.pass();
		auctionBid(game, 1);

		const saved = loadSave(storage());
		expect(saved).not.toBeNull();
		expect(saved?.state.auction?.highBid).toBe(10);
		expect(saved?.state.auction?.highBidderId).toBe(1);

		// Quit and resume: the auction survives the round trip.
		game.quit();
		writeSave(storage(), saved as NonNullable<typeof saved>);
		game.loadSaved();
		game.resume();
		expect(game.state?.auction?.highBid).toBe(10);
		expect(game.canRoll).toBe(false);
		expect(game.canEnd).toBe(false);
	});
});

describe("Direct Asset Trading at the store level (Milestone 7)", () => {
	beforeEach(() => {
		game.quit();
		vi.stubGlobal("localStorage", fakeStorage());
		tradeForm.open = false;
	});
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	/** P0 owns a bare Mars; everyone is solvent; no offer in flight. */
	function offerSetup(): void {
		const s = game.state;
		if (s === null) throw new Error("match should be running");
		game.state = {
			...s,
			ownership: { ...s.ownership, [MARS]: { ownerId: 0, upgrades: 0, mortgaged: false } },
		};
	}

	it("canTrade opens before the roll and locks while an offer is in flight", () => {
		game.start(2);
		offerSetup();
		expect(game.canTrade).toBe(true);

		expect(proposeTrade(game, deal({ creditsA: 100, spacesA: [MARS] }))).toBeNull();
		expect(game.state?.pendingTrade).not.toBeNull();
		// The offer owns the turn: roll, end-turn, and further trades are locked.
		expect(game.canRoll).toBe(false);
		expect(game.canEnd).toBe(false);
		expect(game.canTrade).toBe(false);

		withdrawTradeOffer(game);
		expect(game.canTrade).toBe(true);
	});

	it("accepting executes the swap atomically and frees the turn", () => {
		game.start(2);
		offerSetup();
		proposeTrade(game, deal({ creditsA: 100, spacesA: [MARS] }));
		resolveTrade(game, true);
		expect(game.state?.pendingTrade).toBeNull();
		expect(game.state?.ownership[MARS]?.ownerId).toBe(1);
		expect(game.state?.players[0].credits).toBe(1400);
		expect(game.state?.players[1].credits).toBe(1600);
		expect(game.canTrade).toBe(true);
		expect(game.canRoll).toBe(true);
	});

	it("declining and withdrawing both clear the offer without moving assets", () => {
		game.start(2);
		offerSetup();
		const offer = deal({ creditsA: 100, spacesA: [MARS] });

		proposeTrade(game, offer);
		resolveTrade(game, false);
		expect(game.state?.pendingTrade).toBeNull();
		expect(game.state?.ownership[MARS]?.ownerId).toBe(0);
		expect(game.state?.players[0].credits).toBe(1500);

		proposeTrade(game, offer);
		withdrawTradeOffer(game);
		expect(game.state?.pendingTrade).toBeNull();
		expect(game.state?.ownership[MARS]?.ownerId).toBe(0);
		expect(game.canTrade).toBe(true);
	});

	it("overdrawn and empty offers are rejected with UI-ready copy", () => {
		game.start(2);
		offerSetup();
		const over = proposeTrade(game, deal({ creditsA: 99999 }));
		expect(over).toMatch(/spare|credits/i);
		const empty = proposeTrade(game, deal());
		expect(empty).toMatch(/nothing/i);
		expect(game.state?.pendingTrade).toBeNull();
	});

	it("a mid-trade reload resumes the pending offer from the v3 save", () => {
		game.start(2);
		offerSetup();
		proposeTrade(game, deal({ creditsA: 100, spacesA: [MARS] }));

		const saved = loadSave(storage());
		expect(saved?.state.pendingTrade?.creditsA).toBe(100);
		expect(saved?.state.pendingTrade?.spacesA).toEqual([MARS]);

		game.quit();
		writeSave(storage(), saved as NonNullable<typeof saved>);
		game.loadSaved();
		game.resume();
		expect(game.state?.pendingTrade?.creditsA).toBe(100);
		expect(game.canRoll).toBe(false);
	});
});
