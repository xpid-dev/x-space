import { describe, expect, it } from "vitest";

import { BLACK_HOLE_INDEX, BOARD, sectorAt, spaceAtWrapped } from "$lib/engine/board";
import {
	ANOMALY_DECK,
	CARDS,
	cardText,
	createDecks,
	deckAt,
	drawCard,
	heldCards,
	holdsCard,
	spendKeptCard,
	THRUSTERS_ID,
	TRANSMISSION_DECK,
} from "$lib/engine/cards";
import { dealDeed, netWorth, propertyValue, takeoverPrice } from "$lib/engine/economy";
import {
	answerTakeover,
	createGame,
	endTurn,
	rollDiceAndMove,
	useThrusters,
} from "$lib/engine/game";
import { dealQuickStart, takeoverOffer } from "$lib/engine/modifiers";
import { mulberry32, scriptRng } from "$lib/engine/rng";
import type { GameState, ModifierConfig } from "$lib/engine/types";

/**
 * Both piles are dealt from the session's seed, so a pile can be replayed exactly
 * like a dice script — which is the only reason a card is a *rule* a test can pin
 * down rather than a coin toss somebody has to trust. Seed `20260210` is the same
 * one the browser suite replays, so the two suites watch the same match.
 */
const SEED = 20260210;

/** Every Fast-Pace Modifiers switch on, because that is what the setup screen sells. */
const FAST: ModifierConfig = { quickStart: true, turnLimit: true, hostileTakeover: true };

function match(seed = SEED): GameState {
	return createGame(2, { rng: mulberry32(seed), modifiers: FAST });
}

/** Draws `count` cards for seat 0, ending each turn so nothing is left owed. */
function draw(state: GameState, deck: "anomaly" | "transmission", count: number): string[] {
	const drawn: string[] = [];
	let next = state;

	for (let index = 0; index < count; index++) {
		next = drawCard(next, deck, "P1", mulberry32(index + 1));
		drawn.push(next.lastCard?.id ?? "none");
		next = endTurn(next);
	}

	return drawn;
}

/** Parks seat 0 inside the Event Horizon, owing the repair bill, holding `held`. */
function trapped(state: GameState, held: readonly string[] = []): GameState {
	return {
		...state,
		phase: "awaiting-roll",
		players: state.players.map((ship) =>
			ship.id === "P1"
				? {
						...ship,
						zone: "orbit" as const,
						position: BLACK_HOLE_INDEX,
						inBlackHole: true,
						credits: 1_160,
						kept: [...held],
					}
				: ship,
		),
	};
}

describe("the two draw piles", () => {
	it("ship 14 cards each, and every space that draws one names its pile", () => {
		expect(ANOMALY_DECK).toHaveLength(14);
		expect(TRANSMISSION_DECK).toHaveLength(14);
		expect(ANOMALY_DECK.every((card) => card.deck === "anomaly")).toBe(true);
		expect(TRANSMISSION_DECK.every((card) => card.deck === "transmission")).toBe(true);

		const piles = BOARD.filter((space) => deckAt(space.index) !== undefined);

		// Four spaces on the ring draw, two from each pile, and no space draws
		// from both — which is why a draw can be read as a *sector* fact.
		expect(piles.map((space) => deckAt(space.index))).toEqual([
			"anomaly",
			"transmission",
			"anomaly",
			"transmission",
		]);
	});

	it("deals a shuffled pile, and the same seed deals the same 14 cards in order", () => {
		const first = createDecks(mulberry32(4242));
		const second = createDecks(mulberry32(4242));
		const other = createDecks(mulberry32(4243));

		expect(first.anomaly.draw).toHaveLength(14);
		expect(first.anomaly.discard).toEqual([]);
		expect(first.anomaly.draw).toEqual(second.anomaly.draw);
		expect(first.anomaly.draw).not.toEqual(other.anomaly.draw);
	});

	it("empties a pile before recycling it, so no card repeats while it is held", () => {
		const state = match();
		const first = draw(state, "anomaly", 14);
		const second = draw(state, "anomaly", 15);

		// Fourteen draws empty the pile; the fifteenth recycles it, so fifteen
		// draws can only ever name fourteen cards.
		expect(new Set(first).size).toBe(14);
		expect(second.slice(0, 14)).toEqual(first);
		expect(second).toHaveLength(15);
		expect(new Set(second).size).toBe(14);
	});

	it("quotes a card in the money and distance it actually charged", () => {
		// Eight pips from Earth is Ceres (Sector A7), so a three-space retreat
		// now reaches back to Venus, and a tax has nothing to take from a crew
		// that owns nothing yet.
		const state = rollDiceAndMove(match(), scriptRng([4, 4]));
		const retreat = CARDS["asteroid-field"];

		expect(state.players[0].position).toBe(8);
		expect(cardText(state, retreat, "P1")).toBe(
			"Pay 30 CR in repairs. Fall back 3 spaces to Ceres.",
		);
		expect(cardText(state, CARDS["solar-flare"], "P1")).toBe(
			"You own no Outposts, so there is nothing to tax.",
		);
		expect(cardText(state, CARDS["distress-beacon"], "P1")).toBe(
			"Pay 30 CR to each of the other 1 crews.",
		);
		// Sectors are quoted the same way in the feed, the Dialog and the tiles:
		// column letter + row number inside the 8×8 grid.
		expect(sectorAt(8)).toBe("A7"); // Ceres, where the eight-pip flight ended
		expect(sectorAt(BLACK_HOLE_INDEX)).toBe("A1"); // the Event Horizon itself
	});
});

describe("card effects", () => {
	it("spends a held Thrusters card on one free escape, in one copy", () => {
		const state = trapped(match(), [THRUSTERS_ID]);

		expect(holdsCard(state, "P1", THRUSTERS_ID)).toBe(true);

		// Spending the card is the fuel bill with the bill waived: the pit lets
		// go, the crew still owes its next roll, and the card goes back under
		// the pile it came from.
		const burned = useThrusters(state);

		expect(burned.players[0].inBlackHole).toBe(false);
		expect(burned.players[0].credits).toBe(1_160);
		expect(heldCards(burned, "P1")).toEqual([]);
		expect(burned.decks.transmission.discard).toContain(THRUSTERS_ID);
		expect(burned.log.at(-1)?.message).toContain("clear of the Event Horizon");

		// One copy per hand: with the card gone there is nothing left to spend.
		expect(useThrusters(burned)).toBe(burned);
	});

	it("keeps a kept card in the hand, and out of the pile that lent it", () => {
		const state = trapped(match(), [THRUSTERS_ID]);
		const drawn = drawCard(state, "transmission", "P1", mulberry32(5));

		// The pile keeps dealing its own cards while a crew holds Thrusters: a
		// kept card is not "used up" by one escape, it simply stays held.
		expect(heldCards(drawn, "P1")).toEqual([THRUSTERS_ID]);
		expect(drawn.decks.transmission.draw).toHaveLength(13);

		const spent = spendKeptCard(drawn, "P1", THRUSTERS_ID);

		expect(heldCards(spent, "P1")).toEqual([]);
		expect(spent.decks.transmission.discard).toContain(THRUSTERS_ID);
	});

	it("hands the next crew a deck with nothing owed on it", () => {
		let state = match();

		for (const pips of [2, 2, 2, 2, 2, 2]) {
			state = rollDiceAndMove(state, scriptRng([pips]));
			// One offer at a time, and never one that survives the hand-over.
			expect(state.decision === null || state.decision.kind !== "liquidation").toBe(true);
			state = endTurn(state);
			expect(state.phase).toBe("awaiting-roll");
			expect(state.lastRoll).toBeNull();
			expect(state.decision).toBeNull();
		}
	});
});

describe("the fast-pace modifiers", () => {
	it("deal two planets to each crew under Quick Start", () => {
		const dealt = dealQuickStart(createGame(2, { rng: mulberry32(SEED) }), mulberry32(9));
		const held = dealt.holdings.filter((deed) => deed.ownerId !== "");

		// Two crews, two planets each, and nobody has spent a credit doing it.
		expect(dealt.players.every((ship) => ship.credits === 1_200)).toBe(true);
		expect(held).toHaveLength(4);
		expect(held.filter((deed) => deed.ownerId === "P1")).toHaveLength(2);
		expect(held.filter((deed) => deed.ownerId === "P2")).toHaveLength(2);
	});

	it("offer a hostile takeover at twice the list price, and take it", () => {
		let state = match();

		// A planet in nobody's name is not for sale twice over.
		expect(takeoverOffer(state, 12, "P1")).toBeUndefined();

		state = dealDeed(state, 12, "P2");
		const bid = takeoverOffer(state, 12, "P1");

		expect(bid?.kind).toBe("takeover");
		if (bid?.kind !== "takeover") throw new Error("expected a takeover bid");
		expect(bid.ownerId).toBe("P2");
		expect(bid.price).toBe(takeoverPrice(BOARD[12]));
		expect(bid.price).toBe(240); // Jupiter lists at 120

		// An offer only moves money once the landing crew answers it.
		const offered = { ...state, decision: bid };
		const taken = answerTakeover(offered);

		expect(taken.decision).toBeNull();
		expect(taken.holdings.find((deed) => deed.index === 12)?.ownerId).toBe("P1");
		expect(taken.players[0].credits).toBeLessThan(1_200);
		expect(taken.players[1].credits).toBeGreaterThan(1_200);

		// A crew that cannot cover the bid is never offered the planet at all.
		const broke = { ...state, players: [{ ...state.players[0], credits: 10 }, state.players[1]] };
		expect(takeoverOffer(broke, 12, "P1")).toBeUndefined();

		// An upgraded planet is a fortress, not a for sale sign.
		const fortified = {
			...state,
			holdings: state.holdings.map((deed) => ({ ...deed, builds: 1 })),
		};
		expect(takeoverOffer(fortified, 12, "P1")).toBeUndefined();
	});

	it("cap the match at twenty rounds and crown the highest net worth", () => {
		const state = match();

		expect(state.settings.roundCap).toBe(20);
		expect(state.settings.roundCapScoring).toBe("netWorth");

		// What a crew owns counts as loudly as what it holds in cash, and Quick
		// Start has already dealt P1 two planets before anyone rolled.
		const paid = { ...state, players: [{ ...state.players[0], credits: 500 }, state.players[1]] };

		expect(propertyValue(state, "P1")).toBeGreaterThan(0);
		expect(netWorth(state, "P1")).toBe(1_200 + propertyValue(state, "P1"));
		expect(netWorth(paid, "P1")).toBe(500 + propertyValue(paid, "P1"));
		expect(netWorth(paid, "P1")).toBeLessThan(netWorth(state, "P1"));
		expect(spaceAtWrapped(12).name).toBe("Jupiter");
	});
});
