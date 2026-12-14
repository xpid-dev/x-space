/**
 * Milestone 3 card tests: deck composition, shuffled non-repeating draws,
 * discard/reshuffle cycling, keepable cards, and the full effect surface
 * applied to engine state. Every roll injects exact dice (and, where a
 * specific card must appear, a forced draw) — fully deterministic.
 */
import { describe, expect, it } from "vitest";
import {
	CARD_TABLES,
	COSMIC_ANOMALY_CARDS,
	discardCard,
	drawCard,
	drawForced,
	ESCAPE_THRUSTERS_KEY,
	effectSummary,
	escapeThrusterId,
	SUBSPACE_TRANSMISSION_CARDS,
	shuffleIds,
} from "./cards";
import {
	createGame,
	debugPlacePlayer,
	debugSetBuildings,
	debugSetCredits,
	debugSetOwner,
	resolveCard,
	rollDiceAndMove,
} from "./game";
import type { CardDeck, CardDef, GameState } from "./types";

/** Card spaces on the board, by deck. */
const ANOMALY_SPACES = [4, 18] as const;
const TRANSMISSION_SPACES = [11, 25] as const;

/**
 * Stage a fresh 2-player match with the active ship one roll short of a card
 * space, force a specific card, and roll onto it. Returns the state with the
 * card pending (effect not yet applied).
 */
const drawForcedAt = (
	deck: CardDeck,
	cardId: number,
	space: number,
	dice: [number, number] = [1, 1],
): GameState => {
	const state = debugPlacePlayer(createGame(2, { seed: 7 }), 0, space - dice[0] - dice[1]);
	return rollDiceAndMove(state, { dice, forcedCard: { deck, cardId } });
};

/**
 * One full draw-and-file cycle (what `resolveCard` does in real play): draw
 * from the pile, then file the card to the discard. Returns the card plus
 * the state patch the cycle produced.
 */
const drawOnce = (state: GameState, deck: CardDeck): { card: CardDef; state: GameState } => {
	const result = drawCard(state.decks, deck, state.rngState);
	return {
		card: result.card,
		state: {
			...state,
			decks: discardCard(result.decks, deck, result.card.id),
			rngState: result.rngState ?? state.rngState,
		},
	};
};

describe("card deck tables", () => {
	it("holds 12–16 cards per deck with unique ids, keys, and names", () => {
		for (const deck of Object.keys(CARD_TABLES) as CardDeck[]) {
			const table = CARD_TABLES[deck];
			expect(table.length, `${deck} size`).toBeGreaterThanOrEqual(12);
			expect(table.length, `${deck} size`).toBeLessThanOrEqual(16);
			const ids = table.map((card) => card.id);
			const keys = table.map((card) => card.key);
			const names = table.map((card) => card.name);
			expect(new Set(ids).size).toBe(table.length);
			expect(new Set(keys).size).toBe(table.length);
			expect(new Set(names).size).toBe(table.length);
			ids.forEach((id, index) => {
				expect(id).toBe(index);
			});
			for (const card of table) {
				expect(card.flavor.length).toBeGreaterThan(0);
				expect(card.icon.length).toBeGreaterThan(0);
			}
		}
		// Keys are unique across both decks (held cards are tracked by key).
		const allKeys = [...COSMIC_ANOMALY_CARDS, ...SUBSPACE_TRANSMISSION_CARDS].map((c) => c.key);
		expect(new Set(allKeys).size).toBe(allKeys.length);
	});

	it("targets real board spaces for advance-to effects", () => {
		for (const card of [...COSMIC_ANOMALY_CARDS, ...SUBSPACE_TRANSMISSION_CARDS]) {
			if (card.effect.kind === "advance-to") {
				expect(card.effect.space).toBeGreaterThanOrEqual(0);
				expect(card.effect.space).toBeLessThan(28);
			}
		}
	});

	it("ships exactly one keepable Escape Thrusters card", () => {
		const keepables = [...COSMIC_ANOMALY_CARDS, ...SUBSPACE_TRANSMISSION_CARDS].filter(
			(card) => card.effect.kind === "keep",
		);
		expect(keepables).toHaveLength(1);
		expect(keepables[0]!.key).toBe(ESCAPE_THRUSTERS_KEY);
		expect(escapeThrusterId()).toBe(
			SUBSPACE_TRANSMISSION_CARDS.findIndex((card) => card.key === ESCAPE_THRUSTERS_KEY),
		);
	});

	it("generates effect summaries covering every effect kind", () => {
		const seen = new Set<string>();
		for (const card of [...COSMIC_ANOMALY_CARDS, ...SUBSPACE_TRANSMISSION_CARDS]) {
			const summary = effectSummary(card);
			expect(summary.length).toBeGreaterThan(0);
			seen.add(card.effect.kind);
		}
		expect(seen.size).toBe(11); // every CardEffect variant is represented
		expect(effectSummary(COSMIC_ANOMALY_CARDS[2]!)).toContain("The Moon");
		expect(effectSummary(SUBSPACE_TRANSMISSION_CARDS[1]!)).toContain("Black Hole");
	});
});

describe("deck shuffling and cycling", () => {
	it("shuffles both decks at game start (draw piles are permutations)", () => {
		const state = createGame(2, { seed: 11 });
		for (const deck of Object.keys(CARD_TABLES) as CardDeck[]) {
			const draw = state.decks[deck].draw;
			expect(draw).toHaveLength(CARD_TABLES[deck].length);
			expect([...draw].sort((a, b) => a - b)).toEqual(CARD_TABLES[deck].map((card) => card.id));
			expect(state.decks[deck].discard).toEqual([]);
		}
	});

	it("is deterministic per seed and varies across seeds", () => {
		const order = (seed: number) => createGame(2, { seed }).decks["cosmic-anomaly"].draw;
		expect(order(123)).toEqual(order(123));
		expect(order(123)).not.toEqual(order(456));
	});

	it("never repeats a card until the draw pile is exhausted, then reshuffles", () => {
		let state = createGame(2, { seed: 21 });
		const deck: CardDeck = "cosmic-anomaly";
		const size = CARD_TABLES[deck].length;

		// First full pass: every card exactly once, no repeats.
		const firstPass: number[] = [];
		for (let i = 0; i < size; i += 1) {
			const draw = drawOnce(state, deck);
			firstPass.push(draw.card.id);
			state = draw.state;
		}
		expect(new Set(firstPass).size).toBe(size);
		expect(state.decks[deck].draw).toHaveLength(0);
		expect(state.decks[deck].discard).toHaveLength(size);

		// Second pass: the discard reshuffles into the draw pile.
		const secondPass: number[] = [];
		for (let i = 0; i < size; i += 1) {
			const draw = drawOnce(state, deck);
			secondPass.push(draw.card.id);
			state = draw.state;
		}
		expect(new Set(secondPass).size).toBe(size);
		// Two full cycles → every card seen exactly twice.
		const counts = new Map<number, number>();
		for (const id of [...firstPass, ...secondPass]) counts.set(id, (counts.get(id) ?? 0) + 1);
		expect([...counts.values()]).toEqual(Array(size).fill(2));
	});

	it("reshuffling is deterministic for a given seed", () => {
		const cycle = (seed: number) => {
			let state = createGame(2, { seed });
			const drawn: number[] = [];
			for (let i = 0; i < 28; i += 1) {
				const draw = drawOnce(state, "subspace-transmission");
				drawn.push(draw.card.id);
				state = draw.state;
			}
			return drawn;
		};
		expect(cycle(77)).toEqual(cycle(77));
	});

	it("throws a descriptive error when a deck is exhausted everywhere", () => {
		const state = createGame(2, { seed: 3 });
		const empty = { ...state.decks, "cosmic-anomaly": { draw: [], discard: [] } };
		expect(() => drawCard(empty, "cosmic-anomaly", state.rngState)).toThrowError(
			/no cards left anywhere/,
		);
	});

	it("shuffleIds is a permutation driven by the PRNG", () => {
		const ids = [0, 1, 2, 3, 4, 5, 6, 7];
		const a = shuffleIds(ids, 42);
		const b = shuffleIds(ids, 42);
		expect(a.ids).toEqual(b.ids);
		expect([...a.ids].sort((x, y) => x - y)).toEqual(ids);
		expect(a.rngState).not.toBe(42);
	});

	it("drawForced pulls a specific card from the draw or discard pile", () => {
		const state = createGame(2, { seed: 5 });
		const fromDraw = drawForced(state.decks, "cosmic-anomaly", 3);
		expect(fromDraw.card.id).toBe(3);
		expect(fromDraw.decks["cosmic-anomaly"].draw).not.toContain(3);

		// File it, then force it again from the discard.
		const filed = discardCard(state.decks, "cosmic-anomaly", 3);
		const fromDiscard = drawForced(filed, "cosmic-anomaly", 3);
		expect(fromDiscard.card.id).toBe(3);
		expect(fromDiscard.decks["cosmic-anomaly"].discard).not.toContain(3);

		expect(() => drawForced(state.decks, "cosmic-anomaly", 99)).toThrowError(
			/No cosmic-anomaly card/,
		);
	});
});

describe("card effects applied to engine state", () => {
	it("collect: Mining Dividend pays 100 CR and files to the discard", () => {
		const drawn = drawForcedAt("subspace-transmission", 0, TRANSMISSION_SPACES[0]);
		expect(drawn.pending?.kind).toBe("card");
		const resolved = resolveCard(drawn);
		expect(resolved.players[0]!.credits).toBe(1600);
		expect(resolved.pending).toBeNull();
		expect(resolved.decks["subspace-transmission"].discard).toContain(0);
		expect(
			resolved.log.some(
				(entry) => entry.kind === "card" && entry.message.includes("collects 100 CR"),
			),
		).toBe(true);
	});

	it("pay: Hull Repair costs 50 CR", () => {
		const resolved = resolveCard(drawForcedAt("subspace-transmission", 2, TRANSMISSION_SPACES[0]));
		expect(resolved.players[0]!.credits).toBe(1450);
	});

	it("pay shortfall opens liquidation owed to the Bank", () => {
		const staged = debugSetCredits(
			drawForcedAt("cosmic-anomaly", 8, ANOMALY_SPACES[0]), // Antimatter 150
			0,
			30,
		);
		const resolved = resolveCard(staged);
		expect(resolved.pending).toMatchObject({
			kind: "liquidate",
			debt: 150,
			creditor: null,
			reason: "card",
		});
	});

	it("pay-per-outpost: Solar Flare charges 25 CR per Outpost (Starbase = 3)", () => {
		// Two Outposts on Mercury → 50 CR.
		let staged = debugSetOwner(drawForcedAt("cosmic-anomaly", 1, ANOMALY_SPACES[0]), 1, 0);
		staged = debugSetBuildings(staged, 1, 2);
		expect(resolveCard(staged).players[0]!.credits).toBe(1450);

		// A Starbase counts as three Outposts → 75 CR.
		staged = debugSetOwner(drawForcedAt("cosmic-anomaly", 1, ANOMALY_SPACES[0]), 1, 0);
		staged = debugSetBuildings(staged, 1, 4);
		expect(resolveCard(staged).players[0]!.credits).toBe(1425);

		// No Outposts → the flare passes harmlessly.
		const clean = resolveCard(drawForcedAt("cosmic-anomaly", 1, ANOMALY_SPACES[0]));
		expect(clean.players[0]!.credits).toBe(1500);
		expect(clean.log.some((entry) => entry.message.includes("no Outposts to burn"))).toBe(true);
	});

	it("pay-each-rival: Dark Matter Eddy taxes 50 CR per rival", () => {
		// 2 players → one rival → 50 CR total.
		const two = resolveCard(drawForcedAt("cosmic-anomaly", 5, ANOMALY_SPACES[0]));
		expect(two.players[0]!.credits).toBe(1450);
		expect(two.players[1]!.credits).toBe(1550);

		// 3 players → two rivals → 100 CR total.
		const staged = debugPlacePlayer(createGame(3, { seed: 7 }), 0, 2);
		const drawn = rollDiceAndMove(staged, {
			dice: [1, 1],
			forcedCard: { deck: "cosmic-anomaly", cardId: 5 },
		});
		const three = resolveCard(drawn);
		expect(three.players[0]!.credits).toBe(1400);
		expect(three.players[1]!.credits).toBe(1550);
		expect(three.players[2]!.credits).toBe(1550);
	});

	it("collect-per-galaxy: Quasar Beacon harvests 50 CR per Warp Gate", () => {
		let staged = debugSetOwner(drawForcedAt("cosmic-anomaly", 11, ANOMALY_SPACES[0]), 3, 0);
		staged = debugSetOwner(staged, 10, 0);
		expect(resolveCard(staged).players[0]!.credits).toBe(1600);

		const empty = resolveCard(drawForcedAt("cosmic-anomaly", 11, ANOMALY_SPACES[0]));
		expect(empty.players[0]!.credits).toBe(1500);
		expect(empty.log.some((entry) => entry.message.includes("no Warp Gates"))).toBe(true);
	});

	it("collect-per-outpost: Solar Collectors pay 25 CR per Outpost", () => {
		let staged = debugSetOwner(
			drawForcedAt("subspace-transmission", 5, TRANSMISSION_SPACES[0]),
			2,
			0,
		);
		staged = debugSetBuildings(staged, 2, 3);
		expect(resolveCard(staged).players[0]!.credits).toBe(1575);

		const empty = resolveCard(drawForcedAt("subspace-transmission", 5, TRANSMISSION_SPACES[0]));
		expect(empty.players[0]!.credits).toBe(1500);
	});

	it("keep: Escape Thrusters leave the deck until played", () => {
		const drawn = drawForcedAt("subspace-transmission", escapeThrusterId(), TRANSMISSION_SPACES[0]);
		const resolved = resolveCard(drawn);
		expect(resolved.players[0]!.keptCards).toEqual([ESCAPE_THRUSTERS_KEY]);
		// The card is held — it is neither in the draw pile nor the discard.
		const deck = resolved.decks["subspace-transmission"];
		expect(deck.draw).not.toContain(escapeThrusterId());
		expect(deck.discard).not.toContain(escapeThrusterId());
		expect(deck.draw).toHaveLength(CARD_TABLES["subspace-transmission"].length - 1);
	});

	it("advance-to: Hyperjump flies to The Moon and resolves its landing", () => {
		const drawn = drawForcedAt("cosmic-anomaly", 2, ANOMALY_SPACES[0]); // Hyperjump → 27
		const resolved = resolveCard(drawn);
		expect(resolved.players[0]!.position).toBe(27);
		expect(resolved.lastMove).toMatchObject({ from: 4, to: 27, passedEarth: false, warp: null });
		expect(resolved.pending).toMatchObject({ kind: "buy", space: 27, price: 400 });
	});

	it("advance-to pays rent when the destination belongs to a rival", () => {
		let staged = debugSetOwner(drawForcedAt("cosmic-anomaly", 2, ANOMALY_SPACES[0]), 27, 1);
		staged = debugSetBuildings(staged, 27, 0);
		const resolved = resolveCard(staged);
		expect(resolved.players[0]!.credits).toBe(1450); // Moon base rent 50
		expect(resolved.players[1]!.credits).toBe(1550);
		expect(resolved.lastMove?.landing).toMatchObject({ kind: "rent", space: 27, amount: 50 });
	});

	it("advance-to opens the upgrade bay on your own destination", () => {
		const staged = debugSetOwner(drawForcedAt("cosmic-anomaly", 2, ANOMALY_SPACES[0]), 27, 0);
		const resolved = resolveCard(staged);
		expect(resolved.pending).toMatchObject({ kind: "upgrade", space: 27 });
	});

	it("advance crossing Earth pays the Mission Grant", () => {
		// Nav Boost (+3) from space 25 wraps to Earth (0) — grant applies.
		const drawn = drawForcedAt("subspace-transmission", 10, TRANSMISSION_SPACES[1]);
		const resolved = resolveCard(drawn);
		expect(resolved.players[0]!.position).toBe(0);
		expect(resolved.players[0]!.credits).toBe(1700);
		expect(resolved.lastMove).toMatchObject({ from: 25, to: 0, passedEarth: true });
	});

	it("retreat never pays the Earth grant, even when wrapping backwards", () => {
		// Graviton Backwash (−5) from space 4 wraps to 27 without a grant.
		const staged = debugPlacePlayer(createGame(2, { seed: 7 }), 0, 0);
		const drawn = rollDiceAndMove(staged, {
			dice: [2, 2],
			forcedCard: { deck: "cosmic-anomaly", cardId: 10 },
		});
		expect(drawn.players[0]!.position).toBe(4);
		const resolved = resolveCard(drawn);
		expect(resolved.players[0]!.position).toBe(27);
		expect(resolved.players[0]!.credits).toBe(1500);
		expect(resolved.lastMove).toMatchObject({ from: 4, to: 27, passedEarth: false });
		expect(resolved.pending).toMatchObject({ kind: "buy", space: 27 });
	});

	it("black-hole: Gravity Surge is a direct pull — no grant across Earth", () => {
		// From space 18 the forward flight to 14 crosses Earth; the pull pays
		// nothing and captures the ship.
		const staged = debugPlacePlayer(createGame(2, { seed: 7 }), 0, 16);
		const drawn = rollDiceAndMove(staged, {
			dice: [1, 1],
			forcedCard: { deck: "cosmic-anomaly", cardId: 0 },
		});
		expect(drawn.players[0]!.position).toBe(18);
		const resolved = resolveCard(drawn);
		expect(resolved.players[0]!.position).toBe(14);
		expect(resolved.players[0]!.inBlackHole).toBe(true);
		expect(resolved.players[0]!.blackHoleTurns).toBe(0);
		expect(resolved.players[0]!.credits).toBe(1500);
		expect(resolved.lastMove).toMatchObject({ trapped: true, passedEarth: false });
		expect(resolved.pending).toBeNull();
	});

	it("a card-driven landing on the Black Hole captures the ship", () => {
		// Nav Boost (+3) from space 11 lands directly on 14.
		const drawn = drawForcedAt("subspace-transmission", 10, TRANSMISSION_SPACES[0]);
		const resolved = resolveCard(drawn);
		expect(resolved.players[0]!.position).toBe(14);
		expect(resolved.players[0]!.inBlackHole).toBe(true);
		expect(resolved.lastMove?.trapped).toBe(true);
	});

	it("card-driven moves never chain wormholes — the destination is final", () => {
		// Nav Boost (+3) forced onto the space-4 anomaly tile lands on
		// Wormhole Alpha (7) and simply stays there.
		const drawn = drawForcedAt("subspace-transmission", 10, ANOMALY_SPACES[0]);
		expect(drawn.players[0]!.position).toBe(4);
		const resolved = resolveCard(drawn);
		expect(resolved.players[0]!.position).toBe(7);
		expect(resolved.lastMove).toMatchObject({ from: 4, to: 7, warp: null });
		expect(resolved.pending).toBeNull();
	});

	it("drawing logs the card and resolves with an effect line", () => {
		const drawn = drawForcedAt("cosmic-anomaly", 6, ANOMALY_SPACES[0]); // Solar Sail Bonus
		expect(
			drawn.log.some(
				(entry) => entry.kind === "card" && entry.message.includes("draws Solar Sail Bonus"),
			),
		).toBe(true);
		const resolved = resolveCard(drawn);
		expect(
			resolved.log.some((entry) => entry.message.includes("collects 100 CR — Solar Sail Bonus")),
		).toBe(true);
	});

	it("all 28 cards resolve without crashing across a seeded full cycle", () => {
		// Smoke the whole effect surface through real engine transitions:
		// every card is drawn (forced) and resolved; nothing throws, credits
		// stay finite, and the match keeps moving.
		let state = createGame(3, { seed: 99 });
		let draws = 0;
		for (const deck of Object.keys(CARD_TABLES) as CardDeck[]) {
			for (const card of CARD_TABLES[deck]) {
				const space = deck === "cosmic-anomaly" ? ANOMALY_SPACES[0] : TRANSMISSION_SPACES[0];
				state = debugPlacePlayer(state, state.currentPlayerIndex, space - 2);
				// A previous Gravity Surge may have captured the ship — release
				// it so every iteration starts from a clean rolling state.
				const activeId = state.players[state.currentPlayerIndex]!.id;
				state = {
					...state,
					players: state.players.map((player) =>
						player.id === activeId ? { ...player, inBlackHole: false, blackHoleTurns: 0 } : player,
					),
				};
				state = rollDiceAndMove(state, { dice: [1, 1], forcedCard: { deck, cardId: card.id } });
				expect(state.pending?.kind).toBe("card");
				state = resolveCard(state);
				draws += 1;
				// Clear any follow-on decision so the loop can continue.
				if (state.pending && state.pending.kind !== "card") {
					if (state.pending.kind === "liquidate") {
						state = debugSetCredits(state, state.currentPlayerIndex, state.pending.debt);
					}
					state = { ...state, pending: null };
				}
				if (state.phase === "end-turn") {
					state = { ...state, phase: "roll" };
				}
			}
		}
		expect(draws).toBe(28);
		for (const player of state.players) {
			expect(Number.isFinite(player.credits)).toBe(true);
		}
	});
});
