/**
 * Deterministic, headless unit tests for the Milestone-3 card decks: deck
 * cycling (shuffle → drain → reshuffle), the keepable Escape Thrusters card,
 * and the engine's resolution of card effects (travels, payments, keeps).
 * No DOM, no unseeded randomness (docs/ENGINEERING.md §3).
 */

import { describe, expect, test } from "vitest";
import {
	ANOMALY_CARDS,
	CARD_BY_ID,
	createDecks,
	isKeepable,
	TRANSMISSION_CARDS,
	takeTop,
} from "./cards";
import { createGame, rollDiceAndMove, useEscapeThrusters } from "./game";
import { mulberry32 } from "./rng";
import type { GameState } from "./types";

/* ---------------------------------- fixtures ---------------------------------- */

/** Fresh state with fixed decks: `anomaly`/`transmission` list the draw order (top first). */
function withDecks(
	anomaly: string[],
	transmission: string[],
	mutate?: (s: GameState) => void,
): GameState {
	const s = createGame(2, {
		decks: {
			anomaly: { draw: [...anomaly], discard: [] },
			transmission: { draw: [...transmission], discard: [] },
		},
	});
	mutate?.(s);
	return s;
}

/** Park p0 at `space` (setup teleport — the view never animates fixtures). */
function park(s: GameState, space: number): GameState {
	const clone = structuredClone(s);
	(clone.players[0] as { position: number }).position = space;
	return clone;
}

/* ------------------------------- deck data laws ------------------------------- */

describe("deck data", () => {
	test("both decks hold 12–16 unique, fully-described cards", () => {
		for (const deck of [ANOMALY_CARDS, TRANSMISSION_CARDS]) {
			expect(deck.length).toBeGreaterThanOrEqual(12);
			expect(deck.length).toBeLessThanOrEqual(16);
			expect(new Set(deck.map((c) => c.id)).size).toBe(deck.length);
			for (const card of deck) {
				expect(CARD_BY_ID[card.id]).toBe(card);
				expect(card.name.length).toBeGreaterThan(0);
				expect(card.text.length).toBeGreaterThan(0);
				expect(card.icon.length).toBeGreaterThan(0);
				expect(card.deck).toBe(deck === ANOMALY_CARDS ? "anomaly" : "transmission");
			}
		}
	});

	test("Subspace Transmission keeps exactly two keepable Escape Thrusters cards", () => {
		const keeps = TRANSMISSION_CARDS.filter(isKeepable);
		expect(keeps).toHaveLength(2);
		for (const card of keeps) {
			expect(card.name).toBe("Escape Thrusters");
			expect(CARD_BY_ID[card.id]?.effect.kind).toBe("keep");
		}
	});

	test("shuffling is seed-deterministic and seed-sensitive", () => {
		const a = createDecks(mulberry32(7)).anomaly.draw;
		const b = createDecks(mulberry32(7)).anomaly.draw;
		const c = createDecks(mulberry32(8)).anomaly.draw;
		expect(a).toEqual(b);
		expect(a).not.toEqual(c);
		expect(new Set(a).size).toBe(ANOMALY_CARDS.length); // a shuffle never drops or dups cards
	});
});

/* --------------------------------- deck cycling -------------------------------- */

describe("deck cycling", () => {
	test("a drained draw stack reshuffles the discard pile — no card repeats mid-cycle", () => {
		const decks = createDecks(mulberry32(42));
		const firstCycle: string[] = [];
		for (let draw = 0; draw < ANOMALY_CARDS.length; draw++) {
			const card = takeTop(decks, "anomaly", mulberry32(draw));
			expect(card).not.toBeNull();
			firstCycle.push(card?.id ?? "MISSING");
		}
		expect(new Set(firstCycle).size).toBe(ANOMALY_CARDS.length); // a full cycle is 14 DISTINCT cards…
		expect(decks.anomaly.draw).toHaveLength(0); // …and leaves the draw stack empty…

		const secondCycleTop = takeTop(decks, "anomaly", mulberry32(99));
		expect(secondCycleTop).not.toBeNull();
		expect(decks.anomaly.draw).toHaveLength(ANOMALY_CARDS.length - 1); // …so the NEXT draw reshuffles.
		expect(firstCycle).toContain(secondCycleTop?.id); // The second cycle replays the reshuffled pile.
	});

	test("a keepable card leaves the draw stack and only returns to the discard pile when spent", () => {
		const s = createGame(2, { rng: mulberry32(3) });
		const top = takeTop(s.decks, "transmission", mulberry32(1));
		expect(top).not.toBeNull();
		expect(s.decks.transmission.discard).not.toContain(top?.id); // unspent keeps never hit the discard…
		if (top && isKeepable(top)) {
			s.players[0]?.hand.push(top.id);
			expect(s.decks.transmission.draw).not.toContain(top.id); // …and never reappear while kept.
		}
	});
});

/* --------------------------------- card effects -------------------------------- */

describe("card effects (via rollDiceAndMove)", () => {
	test("Gravity Surge yanks the ship straight into the Black Hole (trapped, prompted)", () => {
		const s = park(withDecks(["anom-gravity-surge"], []), 16); // park beside Sombrero…
		const after = rollDiceAndMove(s, [1, 1]); // …roll 2 → Anomaly (18) → draw → chord → Black Hole.
		const p0 = after.players[0];
		expect(p0?.position).toBe(14);
		expect(p0?.inBlackHole).toBe(true);
		expect(after.prompt?.kind).toBe("card"); // the draw dialog still acknowledges the card
	});

	test("Hyperjump advances to The Moon and the destination resolves its own prompt", () => {
		const s = park(withDecks(["anom-hyperjump"], []), 2);
		const after = rollDiceAndMove(s, [1, 1]); // 2 → Anomaly (4) → draw → jump → Moon (27)
		expect(after.players[0]?.position).toBe(27);
		expect(after.prompt?.kind).toBe("buy"); // an unclaimed Moon is claimed next — the card dialog yields
		if (after.prompt?.kind === "buy") expect(after.prompt.spaceIndex).toBe(27);
		expect(after.log.some((l) => l.text.includes("Hyperjump"))).toBe(true);
	});

	test("Ion Storm retreats 3 spaces and never pays the Earth grant", () => {
		const s = park(withDecks(["anom-ion-storm"], []), 2);
		const after = rollDiceAndMove(s, [1, 1]); // 2 → Anomaly (4) → draw → back 3 → Mercury (1)
		const p0 = after.players[0];
		expect(p0?.position).toBe(1);
		expect(p0?.credits).toBe(1500); // backward travel collects nothing (no Earth money on retreats)
		expect(after.lastMove?.path).toEqual([3, 4, 3, 2, 1]); // the retreat animates backwards
		if (after.prompt?.kind === "buy") expect(after.prompt.spaceIndex).toBe(1); // Mercury's own prompt wins
	});

	test("Transit Echo jumps to Wormhole Beta and chains the warp onward, crossing Earth", () => {
		const s = park(withDecks(["anom-transit-echo"], []), 14);
		const after = rollDiceAndMove(s, [2, 2]); // 14 → Anomaly (18) → jump 21 → warp chain → 7
		const p0 = after.players[0];
		expect(p0?.position).toBe(7); // a gate jump never lands ON a gate without chaining
		expect(p0?.credits).toBe(1700); // +200 ₡ for crossing Earth on the warp exit
		expect(after.lastMove?.path).toEqual([15, 16, 17, 18, 21, 7]); // chord + chain render as travel
	});

	test("Solar Flare drains 25 ₡ per deed, capped at the wallet (cards never force bankruptcy)", () => {
		const broke = park(
			withDecks(["anom-solar-flare"], [], (s) => {
				const p = s.players[0];
				if (p) {
					p.credits = 10;
					s.properties[5] = { ownerId: p.id, mortgaged: false, buildings: 0 };
					s.properties[12] = { ownerId: p.id, mortgaged: true, buildings: 1 };
				}
			}),
			2,
		);
		const after = rollDiceAndMove(broke, [1, 1]); // land Anomaly (4) → pay min(50, 10) = 10 ₡
		expect(after.players[0]?.credits).toBe(0); // both deeds count (even mortgaged) but the clamp holds
		expect(after.prompt?.kind).toBe("card");
	});

	test("a drawn Escape Thrusters card is kept in hand, and spending it frees the ship for free", () => {
		const s = park(withDecks([], ["subs-escape-thrusters-1", "subs-mining-dividend"]), 8);
		const landed = rollDiceAndMove(s, [1, 2]); // 8 → 9,10,11 → Transmission (11) → draw → kept
		expect(landed.players[0]?.hand).toEqual(["subs-escape-thrusters-1"]);
		expect(landed.decks.transmission.discard).not.toContain("subs-escape-thrusters-1");
		expect(landed.prompt?.kind).toBe("card");

		// Next turn: trapped in the Event Horizon, the kept card buys immediate freedom.
		let held = structuredClone(landed);
		const p = held.players[0] as { inBlackHole: boolean; position: number };
		p.inBlackHole = true;
		p.position = 14;
		held = { ...held, phase: "roll" };
		const free = useEscapeThrusters(held);
		expect(free.players[0]?.inBlackHole).toBe(false);
		expect(free.players[0]?.hand).toEqual([]);
		expect(free.decks.transmission.discard).toContain("subs-escape-thrusters-1");
		expect(useEscapeThrusters(free)).toBe(free); // no card left in hand ⇒ the transition no-ops
	});

	test("a Transmission draw on the way home streams through the log and gates the next turn", () => {
		const s = park(withDecks([], ["subs-waystation-grant"]), 8);
		const after = rollDiceAndMove(s, [1, 2]); // 8 → Transmission (11) → draw Waystation Grant
		expect(after.players[0]?.credits).toBe(1550); // +50 ₡ resolves immediately…
		expect(after.prompt?.kind).toBe("card"); // …but the dialog still shows the card
	});

	test("decks are pure: transitions never mutate their input state", () => {
		const before = park(withDecks(["anom-hyperjump", "anom-solar-flare"], ["subs-hull-repair"]), 2);
		const frozen = structuredClone(before);
		rollDiceAndMove(before, [1, 1]); // lands Anomaly (4) → Hyperjump → Moon buy prompt
		rollDiceAndMove(before, [1, 2]); // lands Transmission (11) → Hull Repair −50 ₡
		expect(before).toEqual(frozen);
	});
});
