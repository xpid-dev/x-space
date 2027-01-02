import { describe, expect, it } from "vitest";
import { dropAuctionBidder } from "./auction";
import { getSpace } from "./board";
import {
	CARD_CATALOG,
	cardById,
	cardsForDeck,
	createDecks,
	drawCard,
	ESCAPE_THRUSTER_ID,
	resolveCard,
	useEscapeThruster,
} from "./cards";
import { declineTakeover, passPurchase, skipLanding } from "./economy";
import { createGame } from "./game";
import { declareBankruptcy, payDebt } from "./liquidation";
import { declineTrade } from "./trading";
import type { CardDeck, GameState, PurchasableIndex, SpaceIndex } from "./types";

function at(state: GameState, position: SpaceIndex, credits = 1_500): GameState {
	return {
		...state,
		players: state.players.map((player, index) =>
			index === 0 ? { ...player, position, credits } : player,
		),
	};
}

function drawn(
	deck: CardDeck,
	cardId: string,
	state = createGame(2, undefined, () => 0),
): GameState {
	const card = cardById(cardId);
	if (card.deck !== deck) throw new Error("Card/deck fixture mismatch");
	return {
		...state,
		phase: "card",
		resolution: { kind: "card", playerId: 0, cardId, deck },
		decks: {
			...state.decks,
			[deck]: { draw: [], discard: state.decks[deck].discard.filter((id) => id !== cardId) },
		},
	};
}

function withHolding(
	state: GameState,
	index: PurchasableIndex,
	tier: 0 | 1 | 2 | 3 | 4 = 0,
): GameState {
	const space = getSpace(index);
	if (space.kind !== "property") throw new Error("Expected property");
	return {
		...state,
		holdings: {
			...state.holdings,
			[index]: { status: "owned", ownerId: 0, kind: "property", tier, mortgaged: false },
		},
	};
}

function finishCard(state: GameState): GameState {
	switch (state.phase) {
		case "purchase": {
			let next: GameState = passPurchase(state).state;
			while (next.phase === "auction") next = dropAuctionBidder(next).state;
			return next;
		}
		case "upgrade":
		case "manage":
			return skipLanding(state).state;
		case "takeover":
			return declineTakeover(state).state;
		case "liquidation":
			return payDebt(state).state;
		case "auction": {
			let next: GameState = state;
			while (next.phase === "auction") next = dropAuctionBidder(next).state;
			return next;
		}
		case "trade":
			return declineTrade(state).state;
		case "roll":
		case "end-turn":
			return state;
		case "card":
		case "victory":
			throw new Error(`Unexpected card follow-up phase: ${state.phase}`);
	}
}

function finishDraw(state: GameState, cardId: string): GameState {
	let next = resolveCard(state).state;
	if (cardId === ESCAPE_THRUSTER_ID) {
		next = useEscapeThruster({
			...next,
			phase: "roll",
			resolution: null,
			players: next.players.map((player) =>
				player.id === 0 ? { ...player, position: 14, inBlackHole: true } : player,
			),
		}).state;
	}
	return finishCard(next);
}

describe("card catalog and shuffled decks", () => {
	it("contains 14 unique cards in each deck", () => {
		for (const deck of ["anomaly", "transmission"] as const) {
			const cards = cardsForDeck(deck);
			expect(cards).toHaveLength(14);
			expect(new Set(cards.map((card) => card.id)).size).toBe(14);
			expect(cards.every((card) => card.deck === deck)).toBe(true);
		}
		expect(CARD_CATALOG).toHaveLength(28);
	});

	it("shuffles without replacement and cycles discard only after exhaustion", () => {
		const decks = createDecks(() => 0.25);
		for (const deck of ["anomaly", "transmission"] as const) {
			expect(decks[deck].draw).toHaveLength(14);
			expect(new Set(decks[deck].draw).size).toBe(14);
		}
		const ids = [
			"transmission-mining-dividend",
			"transmission-research-grant",
			"transmission-supply-drop",
		] as const;
		let state = at(
			createGame(2, undefined, () => 0),
			11,
		);
		state = {
			...state,
			decks: {
				...state.decks,
				transmission: { draw: [ids[0], ids[1]], discard: [ids[2]] },
			},
		};
		const first = drawCard(state, "transmission", () => 0);
		expect(first.resolution).toMatchObject({ cardId: ids[0] });
		const firstResolved = resolveCard(first).state;
		expect(firstResolved.decks.transmission.discard).toContain(ids[0]);
		const second = drawCard(firstResolved, "transmission", () => 0);
		expect(second.resolution).toMatchObject({ cardId: ids[1] });
		const secondResolved = resolveCard(second).state;
		expect(secondResolved.decks.transmission.draw).toHaveLength(0);
		const third = drawCard(secondResolved, "transmission", () => 0.999999);
		expect(third.resolution).toMatchObject({ cardId: ids[2] });
		expect(third.decks.transmission.draw).toHaveLength(2);
		expect(third.decks.transmission.discard).toHaveLength(0);
	});

	it("rejects an empty deck and invalid randomness", () => {
		const state = createGame(2, undefined, () => 0);
		const empty = { ...state, decks: { ...state.decks, anomaly: { draw: [], discard: [] } } };
		expect(() => drawCard(empty, "anomaly")).toThrow("empty");
		expect(() => createDecks(() => 1)).toThrow("[0, 1)");
	});
});

describe("card effects", () => {
	it("awards credits and calculates Outpost income with Starbases counting as three", () => {
		let state = withHolding(
			createGame(2, undefined, () => 0),
			1,
			2,
		);
		state = withHolding(state, 2, 4);
		const result = resolveCard(drawn("transmission", "transmission-outpost-dividend", state));
		expect(result.state.players[0]?.credits).toBe(1_500 + 200);
		expect(result.events).toContainEqual(
			expect.objectContaining({ type: "card-awarded", amount: 200 }),
		);
	});

	it("charges per-Outpost fees and routes insufficient fees through liquidation", () => {
		let state = withHolding(
			createGame(2, undefined, () => 0),
			1,
			1,
		);
		state = {
			...state,
			players: state.players.map((player, index) =>
				index === 0 ? { ...player, credits: 20 } : player,
			),
		};
		const result = resolveCard(drawn("anomaly", "anomaly-solar-flare", state));
		expect(result.state.phase).toBe("liquidation");
		expect(result.state.resolution).toMatchObject({ amount: 25, creditorId: null, reason: "fee" });
		const affordable = resolveCard(drawn("anomaly", "anomaly-solar-flare", at(state, 4, 100)));
		expect(affordable.state.players[0]?.credits).toBe(75);
		expect(affordable.state.phase).toBe("end-turn");
	});

	it("moves to the Black Hole, pays Earth once, and warps without recursive card draws", () => {
		const capture = resolveCard(
			drawn(
				"anomaly",
				"anomaly-gravity-surge",
				at(
					createGame(2, undefined, () => 0),
					12,
				),
			),
		);
		expect(capture.flight?.state.players[0]).toMatchObject({ position: 14, inBlackHole: true });
		expect(capture.flight?.events.some((event) => event.type === "black-hole-capture")).toBe(true);
		const earth = resolveCard(
			drawn(
				"anomaly",
				"anomaly-earthward-burn",
				at(
					createGame(2, undefined, () => 0),
					26,
				),
			),
		);
		expect(earth.flight?.state.players[0]?.credits).toBe(1_700);
		expect(earth.flight?.events.filter((event) => event.type === "earth-grant")).toHaveLength(1);
		const warp = resolveCard(
			drawn(
				"anomaly",
				"anomaly-wormhole-detour",
				at(
					createGame(2, undefined, () => 0),
					5,
				),
			),
		);
		expect(warp.flight?.state.players[0]?.position).toBe(21);
		expect(warp.flight?.segments.map((segment) => segment.kind)).toEqual(["step", "step", "warp"]);
	});

	it("keeps Escape Thrusters out of the discard until consumed", () => {
		let state = at(
			createGame(2, undefined, () => 0),
			14,
		);
		state = {
			...state,
			players: state.players.map((player, index) =>
				index === 0 ? { ...player, inBlackHole: true } : player,
			),
		};
		const kept = resolveCard(drawn("transmission", ESCAPE_THRUSTER_ID, state));
		expect(kept.state.players[0]?.escapeThrusters).toEqual([ESCAPE_THRUSTER_ID]);
		expect(kept.state.decks.transmission.discard).not.toContain(ESCAPE_THRUSTER_ID);
		const used = useEscapeThruster({ ...kept.state, phase: "roll", resolution: null });
		expect(used.state.players[0]).toMatchObject({ inBlackHole: false, escapeThrusters: [] });
		expect(used.state.decks.transmission.discard).toContain(ESCAPE_THRUSTER_ID);
		const trappedAgain = {
			...used.state,
			phase: "roll" as const,
			resolution: null,
			players: used.state.players.map((player, index) =>
				index === 0 ? { ...player, inBlackHole: true } : player,
			),
		};
		expect(() => useEscapeThruster(trappedAgain)).toThrow("No Escape Thruster");
	});

	it("cancels an active Black Hole fuel debt when a kept thruster is spent", () => {
		let state = at(
			createGame(2, undefined, () => 0),
			14,
			0,
		);
		state = {
			...state,
			phase: "liquidation",
			resolution: {
				kind: "liquidation",
				debtorId: 0,
				creditorId: null,
				space: 14,
				amount: 50,
				reason: "fee",
			},
			players: state.players.map((player) =>
				player.id === 0
					? { ...player, inBlackHole: true, escapeThrusters: [ESCAPE_THRUSTER_ID] }
					: player,
			),
			decks: {
				...state.decks,
				transmission: {
					draw: state.decks.transmission.draw.filter((id) => id !== ESCAPE_THRUSTER_ID),
					discard: [],
				},
			},
		};
		const result = useEscapeThruster(state);
		expect(result.state.phase).toBe("end-turn");
		expect(result.state.players[0]).toMatchObject({ inBlackHole: false, escapeThrusters: [] });
		expect(result.events).toContainEqual(
			expect.objectContaining({ type: "debt-cancelled", amount: 50, space: 14 }),
		);
		expect(result.state.decks.transmission.discard).toContain(ESCAPE_THRUSTER_ID);
	});

	it("returns kept cards to the discard on bankruptcy", () => {
		let state = at(
			createGame(2, undefined, () => 0),
			14,
			0,
		);
		state = {
			...state,
			players: state.players.map((player, index) =>
				index === 0
					? { ...player, inBlackHole: true, escapeThrusters: [ESCAPE_THRUSTER_ID] }
					: player,
			),
		};
		const liquidation = {
			...state,
			phase: "liquidation" as const,
			resolution: {
				kind: "liquidation" as const,
				debtorId: 0,
				creditorId: null,
				space: 14 as const,
				amount: 50,
				reason: "fee" as const,
			},
		};
		const result = declareBankruptcy(liquidation);
		expect(result.state.players[0]?.escapeThrusters).toEqual([]);
		expect(result.state.decks.transmission.discard).toContain(ESCAPE_THRUSTER_ID);
	});
});

describe("direct movement and complete card boundaries", () => {
	it("places direct targets without false Earth grants and keeps warp copy truthful", () => {
		const pulled = resolveCard(
			drawn(
				"anomaly",
				"anomaly-gravity-surge",
				at(
					createGame(2, undefined, () => 0),
					18,
				),
			),
		);
		expect(pulled.flight?.state.players[0]).toMatchObject({
			position: 14,
			credits: 1_500,
			inBlackHole: true,
		});
		expect(pulled.flight?.segments.map((segment) => `${segment.from}>${segment.to}`)).toEqual([
			"18>17",
			"17>16",
			"16>15",
			"15>14",
		]);
		expect(pulled.flight?.events.filter((event) => event.type === "earth-grant")).toHaveLength(0);

		const beacon = resolveCard(
			drawn(
				"anomaly",
				"anomaly-warp-beacon",
				at(
					createGame(2, undefined, () => 0),
					4,
				),
			),
		);
		expect(beacon.flight?.state.players[0]).toMatchObject({ position: 7, credits: 1_700 });
		expect(beacon.flight?.events.filter((event) => event.type === "earth-grant")).toHaveLength(1);
		expect(beacon.flight?.segments.map((segment) => `${segment.from}>${segment.to}`)).toEqual([
			"4>3",
			"3>2",
			"2>1",
			"1>0",
			"0>27",
			"27>26",
			"26>25",
			"25>24",
			"24>23",
			"23>22",
			"22>21",
			"21>7",
		]);
		expect(cardById("anomaly-warp-beacon").summary).toContain("Sector 7");
		expect(
			CARD_CATALOG.filter(
				(card) => card.effect.type === "move" && card.effect.target !== undefined,
			).every((card) => card.summary.includes("shortest orbital path")),
		).toBe(true);

		const earthward = resolveCard(
			drawn(
				"anomaly",
				"anomaly-earthward-burn",
				at(
					createGame(2, undefined, () => 0),
					1,
				),
			),
		);
		expect(earthward.flight?.segments.map((segment) => `${segment.from}>${segment.to}`)).toEqual([
			"1>0",
		]);
		expect(earthward.flight?.state.players[0]?.credits).toBe(1_700);
		expect(cardById("anomaly-earthward-burn").summary).toContain("shortest orbital path");
	});

	it.each(["anomaly", "transmission"] as const)(
		"cycles all 14 %s cards without repeats",
		(deck) => {
			const ids = cardsForDeck(deck).map((card) => card.id);
			let state = createGame(2, undefined, () => 0);
			state = {
				...state,
				players: state.players.map((player) =>
					player.id === 0 ? { ...player, credits: 100_000 } : player,
				),
				decks: { ...state.decks, [deck]: { draw: ids, discard: [] } },
			};
			for (let cycle = 0; cycle < 2; cycle += 1) {
				const seen: string[] = [];
				for (let index = 0; index < ids.length; index += 1) {
					const next = drawCard(state, deck, () => 0);
					if (next.phase !== "card") throw new Error("Expected a drawn card");
					const cardId = next.resolution.cardId;
					seen.push(cardId);
					state = finishDraw(next, cardId);
				}
				expect(seen).toHaveLength(14);
				expect(new Set(seen).size).toBe(14);
				expect([...seen].sort()).toEqual([...ids].sort());
				expect(state.decks[deck].draw).toHaveLength(0);
				expect(state.decks[deck].discard).toHaveLength(14);
			}
		},
	);

	for (const card of CARD_CATALOG) {
		it(`resolves ${card.id} exactly once`, () => {
			const state = withHolding(
				at(
					createGame(2, undefined, () => 0),
					4,
					100_000,
				),
				1,
				2,
			);
			const result = resolveCard(drawn(card.deck, card.id, state));
			expect(result.events.filter((event) => event.type === "card-resolved")).toHaveLength(1);
			if (card.effect.type === "credit" || card.effect.type === "fee") {
				const amount = card.effect.amount + (card.effect.perOutpost ?? 0) * 2;
				const expected = card.effect.type === "credit" ? 100_000 + amount : 100_000 - amount;
				expect(result.state.players[0]?.credits).toBe(expected);
				expect(result.events).toContainEqual(
					expect.objectContaining({
						type: card.effect.type === "credit" ? "card-awarded" : "card-fee-paid",
						amount,
					}),
				);
			} else if (card.effect.type === "keep") {
				expect(result.state.players[0]?.escapeThrusters).toContain(card.id);
				expect(result.state.decks[card.deck].discard).not.toContain(card.id);
			} else {
				expect(result.flight).not.toBeNull();
				expect(result.state.decks[card.deck].discard).toContain(card.id);
			}
			expect(() => resolveCard(result.state)).toThrow("Cannot resolve");
		});
	}

	it("handles zero-cost and unaffordable fees without double resolution", () => {
		const zero = resolveCard(
			drawn(
				"anomaly",
				"anomaly-solar-flare",
				at(
					createGame(2, undefined, () => 0),
					4,
					0,
				),
			),
		);
		expect(zero.state.phase).toBe("end-turn");
		expect(zero.state.players[0]?.credits).toBe(0);
		expect(zero.events).toContainEqual(
			expect.objectContaining({ type: "card-fee-paid", amount: 0 }),
		);

		const insufficient = resolveCard(
			drawn(
				"anomaly",
				"anomaly-asteroid-impact",
				at(
					createGame(2, undefined, () => 0),
					4,
					74,
				),
			),
		);
		expect(insufficient.state.phase).toBe("liquidation");
		expect(insufficient.state.resolution).toMatchObject({ amount: 75, creditorId: null });
	});

	it("rejects card draws and resolutions in invalid phases", () => {
		const initial = createGame(2, undefined, () => 0);
		expect(() => resolveCard(initial)).toThrow("Cannot resolve");
		expect(() => useEscapeThruster(initial)).toThrow("only available");
		const purchase: GameState = {
			...initial,
			phase: "purchase",
			resolution: { kind: "purchase", playerId: 0, space: 2 },
		};
		expect(() => drawCard(purchase, "anomaly")).toThrow("Cannot draw");
		expect(() => resolveCard(purchase)).toThrow("Cannot resolve");
	});
});
