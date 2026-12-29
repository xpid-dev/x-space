import { describe, expect, it } from "vitest";
import { resolveCard } from "./card-actions";
import { at, drawAt, own } from "./card-test-utils";
import { assertCardCatalog, CARD_CATALOG, cardById, cardsForKind, drawCard } from "./cards";
import { calculateRent } from "./economy";
import {
	buildUpgrade,
	buyTakeover,
	cancelUpgrade,
	canDeclareBankruptcy,
	createGame,
	declareBankruptcy,
	endTurn,
	passTakeover,
	payDebt,
	rollDiceAndMove,
	sellUpgrade,
	useEscapeThrusters,
} from "./game";
import { moveBy } from "./movement";
import { STARTING_CREDITS, TURN_LIMIT_ROUNDS } from "./rules";
import type { AssetTier, CardDefinition } from "./types";
import { assertGameState } from "./validation";

describe("card decks", () => {
	it("contains two unique 14-card catalogs", () => {
		expect(CARD_CATALOG).toHaveLength(28);
		expect(new Set(CARD_CATALOG.map((card) => card.id)).size).toBe(28);
		expect(cardsForKind("cosmic-anomaly")).toHaveLength(14);
		expect(cardsForKind("subspace-transmission")).toHaveLength(14);
		expect(cardById("escape-thrusters").keepable).toBe(true);
	});

	it("rejects malformed catalog effects and backward relative movement", () => {
		const invalid = CARD_CATALOG.map((card) =>
			card.id === "warp-current"
				? { ...card, effect: { kind: "move" as const, distance: -1 } }
				: card,
		) as CardDefinition[];
		expect(() => assertCardCatalog(invalid)).toThrow(/forward/);
		const player = createGame(2).players[0];
		if (!player) throw new Error("Expected a player");
		expect(() => moveBy(player, -1)).toThrow(/non-negative/);
		expect(() => moveBy(player, 1.5)).toThrow(/non-negative/);
	});

	it("shuffles without mutating and cycles every card before reshuffling", () => {
		let state = createGame(2, { random: () => 0.25 });
		const original = state.decks["cosmic-anomaly"].draw;
		const firstCycle: string[] = [];
		for (let index = 0; index < 14; index += 1) {
			const drawn = drawCard(state, "cosmic-anomaly", () => 0.5);
			if (!drawn) throw new Error("Expected a card");
			state = drawn.state;
			firstCycle.push(drawn.cardId);
		}
		expect(new Set(firstCycle).size).toBe(14);
		expect(state.decks["cosmic-anomaly"].draw).toHaveLength(0);
		expect(state.decks["cosmic-anomaly"].discard).toHaveLength(14);
		expect(original).not.toEqual(state.decks["cosmic-anomaly"].draw);
		const next = drawCard(state, "cosmic-anomaly", () => 0.5);
		if (!next) throw new Error("Expected reshuffled card");
		expect(next.state.decks["cosmic-anomaly"].draw).toHaveLength(13);
		expect(next.state.decks["cosmic-anomaly"].discard).toEqual([next.cardId]);
		expect(next.drawId).toBe(15);
	});

	it("returns no card when both piles are empty, even with a preferred fixture", () => {
		const state = createGame(2);
		const empty = {
			...state,
			decks: {
				...state.decks,
				"cosmic-anomaly": { ...state.decks["cosmic-anomaly"], draw: [], discard: [] },
			},
		};
		expect(drawCard(empty, "cosmic-anomaly", () => 0, "solar-wind")).toBeNull();
	});

	it("gives repeated draws a new instance key after reshuffling", () => {
		let state = createGame(2);
		let firstDrawId: number | null = null;
		for (let index = 0; index < 14; index += 1) {
			const drawn = drawCard(state, "cosmic-anomaly", () => 0.5);
			if (!drawn) throw new Error("Expected a card");
			if (drawn.cardId === "solar-wind") firstDrawId = drawn.drawId;
			state = drawn.state;
		}
		const repeated = drawCard(state, "cosmic-anomaly", () => 0.5, "solar-wind");
		if (!repeated || firstDrawId === null) throw new Error("Expected repeated card draws");
		expect(repeated.cardId).toBe("solar-wind");
		expect(repeated.drawId).not.toBe(firstDrawId);
	});

	it("keeps Escape Thrusters out of the deck and returns them when used", () => {
		let state = createGame(2);
		state = {
			...state,
			players: state.players.map((player) =>
				player.id === 0
					? {
							...player,
							position: 14,
							inBlackHole: true,
							blackHoleTurns: 1,
							heldCards: ["escape-thrusters"],
						}
					: player,
			),
			decks: {
				...state.decks,
				"subspace-transmission": {
					...state.decks["subspace-transmission"],
					draw: state.decks["subspace-transmission"].draw.filter(
						(card) => card !== "escape-thrusters",
					),
				},
			},
			phase: { status: "black-hole-payment", dice: [1, 2] },
		};
		const used = useEscapeThrusters(state);
		expect(used.players[0].credits).toBe(STARTING_CREDITS);
		expect(used.players[0].heldCards).toEqual([]);
		expect(used.players[0].inBlackHole).toBe(false);
		expect(used.decks["subspace-transmission"].discard).toContain("escape-thrusters");
	});
});

describe("card effects", () => {
	it("applies credit gains once and leaves the drawn card in discard", () => {
		let state = createGame(2);
		state = drawAt(state, "solar-wind");
		expect(state.phase.status).toBe("card");
		const resolved = resolveCard(state);
		expect(resolved.players[0].credits).toBe(STARTING_CREDITS + 75);
		expect(resolved.decks["cosmic-anomaly"].discard).toContain("solar-wind");
		expect(resolved.players[0].heldCards).toEqual([]);
	});

	it("charges per-Outpost and per-Galaxy effects from canonical ownership", () => {
		let state = own(createGame(2), 1, 0, 1);
		state = own(state, 2, 0, 4);
		state = own(state, 3, 0);
		state = drawAt(state, "solar-flare");
		const resolved = resolveCard(state);
		expect(resolved.players[0].credits).toBe(STARTING_CREDITS - 100);
		state = drawAt(createGame(2), "gravity-well");
		expect(resolveCard(state).players[0].credits).toBe(STARTING_CREDITS);
		let galaxies = own(createGame(2), 3, 0);
		galaxies = own(galaxies, 10, 0);
		galaxies = drawAt(galaxies, "gravity-well");
		expect(resolveCard(galaxies).players[0].credits).toBe(STARTING_CREDITS - 40);
	});

	it("uses card debt liquidation without charging twice", () => {
		let state = drawAt(createGame(2), "asteroid-field");
		state = {
			...state,
			players: state.players.map((player) =>
				player.id === 0 ? { ...player, credits: 0 } : player,
			),
		};
		const debt = resolveCard(state);
		expect(debt.phase).toMatchObject({
			status: "liquidation",
			debt: 40,
			continuation: { kind: "card", cardId: "asteroid-field" },
		});
		expect(canDeclareBankruptcy(debt)).toBe(true);
		const bankrupt = declareBankruptcy(debt);
		expect(bankrupt.players[0].bankrupt).toBe(true);
	});

	it("pays a card fee exactly once and rejects a second payment", () => {
		let state = drawAt(createGame(2), "asteroid-field");
		state = {
			...state,
			players: state.players.map((player) =>
				player.id === 0 ? { ...player, credits: 10 } : player,
			),
		};
		const debt = resolveCard(state);
		const funded = {
			...debt,
			players: debt.players.map((player) =>
				player.id === 0 ? { ...player, credits: 40 } : player,
			),
		};
		const paid = payDebt(funded);
		expect(paid.players[0].credits).toBe(0);
		expect(paid.phase.status).toBe("awaiting-end");
		expect(() => payDebt(paid)).toThrow("Liquidation");
	});

	it("moves to a destination without recursively drawing another card", () => {
		const state = drawAt(createGame(2), "hyperjump");
		const resolved = resolveCard(state);
		expect(resolved.players[0].position).toBe(27);
		expect(resolved.phase.status).toBe("purchase");
	});

	it("traps a ship pulled into the Black Hole", () => {
		const state = drawAt(createGame(2), "gravity-surge");
		const resolved = resolveCard(state);
		expect(resolved.players[0]).toMatchObject({ position: 14, inBlackHole: true });
		expect(resolved.phase.status).toBe("awaiting-end");
	});
});

describe("state validation regressions", () => {
	it("returns held cards to their deck when a player goes bankrupt", () => {
		let state = createGame(3);
		state = {
			...state,
			players: state.players.map((player) =>
				player.id === 0 ? { ...player, heldCards: ["escape-thrusters"] } : player,
			),
			decks: {
				...state.decks,
				"subspace-transmission": {
					...state.decks["subspace-transmission"],
					draw: state.decks["subspace-transmission"].draw.filter(
						(card) => card !== "escape-thrusters",
					),
				},
			},
		};
		state = own(state, 2, 1);
		state = {
			...state,
			players: state.players.map((player) =>
				player.id === 0 ? { ...player, credits: 0, position: 0 } : player,
			),
		};
		const debt = rollDiceAndMove(state, [1, 1]);
		const bankrupt = declareBankruptcy(debt);
		expect(bankrupt.players[0]).toMatchObject({ bankrupt: true, heldCards: [] });
		expect(bankrupt.decks["subspace-transmission"].discard).toContain("escape-thrusters");
		expect(() => assertGameState(bankrupt)).not.toThrow();
	});

	it("rejects remote card phases and non-keepable held cards", () => {
		const remote = { ...drawAt(createGame(2), "solar-wind"), currentPlayerIndex: 1 };
		expect(() => assertGameState(remote)).toThrow(/current space/);
		let invalidHeld = createGame(2);
		invalidHeld = {
			...invalidHeld,
			players: invalidHeld.players.map((player) =>
				player.id === 0 ? { ...player, heldCards: ["solar-wind"] } : player,
			),
			decks: {
				...invalidHeld.decks,
				"cosmic-anomaly": {
					...invalidHeld.decks["cosmic-anomaly"],
					draw: invalidHeld.decks["cosmic-anomaly"].draw.filter((card) => card !== "solar-wind"),
				},
			},
		};
		expect(() => assertGameState(invalidHeld)).toThrow(/keepable/);
	});

	it("rejects malformed takeover prices and stale card liquidation draws", () => {
		let takeover = createGame(2, { modifiers: { hostileTakeover: true } });
		takeover = own(takeover, 2, 1);
		const landed = rollDiceAndMove(
			{
				...takeover,
				players: takeover.players.map((player) =>
					player.id === 0 ? { ...player, position: 0 } : player,
				),
			},
			[1, 1],
		);
		const takeoverPhase = landed.phase;
		if (takeoverPhase.status !== "takeover") throw new Error("Expected takeover");
		expect(() =>
			assertGameState({
				...landed,
				phase: { ...takeoverPhase, price: null as unknown as number },
			}),
		).toThrow(/invalid asset/);

		let card = drawAt(createGame(2), "asteroid-field");
		card = {
			...card,
			players: card.players.map((player) => (player.id === 0 ? { ...player, credits: 0 } : player)),
		};
		const debt = resolveCard(card);
		const liquidationPhase = debt.phase;
		if (
			liquidationPhase.status !== "liquidation" ||
			liquidationPhase.continuation.kind !== "card"
		) {
			throw new Error("Expected card liquidation");
		}
		const cardContinuation = liquidationPhase.continuation;
		expect(() =>
			assertGameState({
				...debt,
				phase: {
					...liquidationPhase,
					continuation: { ...cardContinuation, drawId: cardContinuation.drawId + 1 },
				},
			}),
		).toThrow(/debt source/);
	});

	it("rejects a stale pending card even when its draw sequence matches", () => {
		let state = drawAt(createGame(2), "solar-wind");
		if (state.phase.status !== "card") throw new Error("Expected a card phase");
		state = {
			...state,
			decks: {
				...state.decks,
				"cosmic-anomaly": {
					...state.decks["cosmic-anomaly"],
					draw: state.decks["cosmic-anomaly"].draw.filter((card) => card !== "ion-storm"),
					discard: [...state.decks["cosmic-anomaly"].discard, "ion-storm"],
				},
			},
			phase: { ...state.phase, cardId: "solar-wind" },
		};
		expect(() => assertGameState(state)).toThrow(/draw or card space/);
	});

	it("rejects a Turn Limit winner who does not have the highest net worth", () => {
		let state = createGame(2, { modifiers: { turnLimit: true } });
		state = {
			...state,
			round: TURN_LIMIT_ROUNDS,
			currentPlayerIndex: 1,
			players: state.players.map((player) =>
				player.id === 0 ? { ...player, credits: 1000 } : { ...player, credits: 100 },
			),
			phase: { status: "victory", winnerId: 1, reason: "turn-limit" },
		};
		expect(() => assertGameState(state)).toThrow(/highest net worth/);
	});
});

describe("Speed Modifiers", () => {
	it("deals two unique unowned properties per player without charging", () => {
		const state = createGame(4, {
			modifiers: { quickStart: true },
			random: () => 0.4,
		});
		const owned = state.assets.filter((asset) => asset.ownerId !== null);
		expect(owned).toHaveLength(8);
		expect(new Set(owned.map((asset) => asset.spaceIndex)).size).toBe(8);
		expect(owned.every((asset) => asset.tier === 0)).toBe(true);
		expect(
			owned.every((asset) =>
				[1, 2, 5, 6, 8, 9, 12, 13, 15, 16, 19, 20, 22, 23, 26, 27].includes(asset.spaceIndex),
			),
		).toBe(true);
		expect(state.players.every((player) => player.credits === STARTING_CREDITS)).toBe(true);
	});

	it("ends after 20 completed rounds by net worth with lowest-id ties", () => {
		let state = createGame(2, { modifiers: { turnLimit: true } });
		state = {
			...state,
			round: TURN_LIMIT_ROUNDS - 1,
			currentPlayerIndex: 1,
			phase: { status: "awaiting-end", dice: [1, 1], outcome: "moved" },
		};
		const victory = endTurn(state);
		expect(victory.round).toBe(TURN_LIMIT_ROUNDS);
		expect(victory.phase).toEqual({ status: "victory", winnerId: 0, reason: "turn-limit" });
		expect(() => assertGameState(victory)).not.toThrow();
	});

	it("gives elimination priority over a Turn Limit victory", () => {
		let state = createGame(2, { modifiers: { turnLimit: true } });
		state = {
			...state,
			round: TURN_LIMIT_ROUNDS - 1,
			players: state.players.map((player) =>
				player.id === 1 ? { ...player, bankrupt: true } : player,
			),
			phase: { status: "awaiting-end", dice: [1, 1], outcome: "moved" },
		};
		const victory = endTurn(state);
		expect(victory.phase).toEqual({ status: "victory", winnerId: 0, reason: "elimination" });
	});

	it("offers Pass when a takeover is unaffordable and resolves normal rent debt", () => {
		let state = createGame(2, { modifiers: { hostileTakeover: true } });
		state = own(state, 2, 1);
		state = {
			...state,
			players: state.players.map((player) =>
				player.id === 0 ? { ...player, credits: 0, position: 0 } : player,
			),
		};
		const landed = rollDiceAndMove(state, [1, 1]);
		expect(() => buyTakeover(landed)).toThrow("Insufficient credits");
		const passed = passTakeover(landed);
		expect(passed.phase).toMatchObject({
			status: "liquidation",
			debt: 4,
			creditorId: 1,
			continuation: { kind: "end-turn" },
		});
	});

	it("transfers a mortgaged unupgraded planet atomically and clears its mortgage", () => {
		let state = createGame(2, { modifiers: { hostileTakeover: true } });
		state = own(state, 2, 1);
		state = {
			...state,
			assets: state.assets.map((asset) =>
				asset.spaceIndex === 2 ? { ...asset, mortgaged: true } : asset,
			),
		};
		const landed = rollDiceAndMove(at(state, 0), [1, 1]);
		expect(landed.phase).toMatchObject({ status: "takeover", sellerId: 1, price: 120 });
		const bought = buyTakeover(landed);
		expect(bought.players[0].credits).toBe(STARTING_CREDITS - 120);
		expect(bought.players[1].credits).toBe(STARTING_CREDITS + 120);
		expect(bought.assets.find((asset) => asset.spaceIndex === 2)).toMatchObject({
			ownerId: 0,
			mortgaged: false,
		});
	});

	it("passes a takeover into normal rent rather than skipping it", () => {
		let state = createGame(2, { modifiers: { hostileTakeover: true } });
		state = own(state, 2, 1);
		const landed = rollDiceAndMove(at(state, 0), [1, 1]);
		const passed = passTakeover(landed);
		expect(passed.players[0].credits).toBe(STARTING_CREDITS - 4);
		expect(passed.players[1].credits).toBe(STARTING_CREDITS + 4);
	});
});

describe("liquidation and rent regressions", () => {
	it("rejects cancellation after liquidation mutations but permits insolvent bankruptcy", () => {
		let state = own(createGame(2), 27, 0);
		state = own(state, 5, 0, 1);
		state = at(state, 25, 0);
		const debt = buildUpgrade(rollDiceAndMove(state, [1, 1]));
		const sold = sellUpgrade(debt, 5);
		expect(() => cancelUpgrade(sold)).toThrow("cannot be canceled");
		expect(canDeclareBankruptcy(sold)).toBe(true);
		expect(declareBankruptcy(sold).players[0].bankrupt).toBe(true);
	});

	it.each(["unowned", "mortgaged", "galaxy"] as const)(
		"fails closed for malformed %s rent assets",
		(kind) => {
			let state = createGame(2);
			const index = kind === "galaxy" ? 3 : 1;
			state = {
				...state,
				assets: state.assets.map((asset) =>
					asset.spaceIndex === index
						? {
								...asset,
								ownerId: kind === "unowned" ? null : 1,
								tier: 99 as AssetTier,
								mortgaged: kind === "mortgaged",
							}
						: asset,
				),
			};
			expect(() => calculateRent(state, index)).toThrow("canonical asset tier");
		},
	);
});
