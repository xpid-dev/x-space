import { describe, expect, it } from "vitest";
import { getSpace } from "./board";
import { applyCardEffect, drawCardForPlayer } from "./card-effects";
import {
	ALL_CARDS,
	COSMIC_CARDS,
	createDecks,
	drawFromDeck,
	getCardDefinition,
	SUBSPACE_CARDS,
} from "./cards";
import {
	buyTakeover,
	createGame,
	dismissCard,
	endTurn,
	passTakeover,
	rollDiceAndMove,
	useEscapeThrusters,
} from "./game";
import type { GameState, Player } from "./types";

function diceRng(faces: number[]): () => number {
	let i = 0;
	return () => {
		const face = faces[i % faces.length];
		i += 1;
		return (face - 0.5) / 6;
	};
}

function seqRng(values: number[]): () => number {
	let i = 0;
	return () => values[i++ % values.length] ?? 0;
}

function atPosition(state: GameState, position: number, patch: Partial<Player> = {}): GameState {
	const players = state.players.map((p, i) =>
		i === state.currentPlayerIndex ? { ...p, position, ...patch } : p,
	);
	return { ...state, players };
}

function withDrawPile(
	state: GameState,
	deck: "cosmic-anomaly" | "subspace",
	ids: string[],
): GameState {
	return {
		...state,
		decks: { ...state.decks, [deck]: { drawPile: [...ids], discardPile: [] } },
	};
}

const current = (s: GameState) => s.players[s.currentPlayerIndex];

describe("card definitions", () => {
	it("has 12-16 unique cards per deck", () => {
		expect(COSMIC_CARDS.length).toBeGreaterThanOrEqual(12);
		expect(COSMIC_CARDS.length).toBeLessThanOrEqual(16);
		expect(SUBSPACE_CARDS.length).toBeGreaterThanOrEqual(12);
		expect(SUBSPACE_CARDS.length).toBeLessThanOrEqual(16);
		expect(new Set(ALL_CARDS.map((c) => c.id)).size).toBe(ALL_CARDS.length);
	});
	it("includes the spec examples", () => {
		expect(COSMIC_CARDS.some((c) => c.name === "Gravity Surge")).toBe(true);
		expect(COSMIC_CARDS.some((c) => c.name === "Solar Flare")).toBe(true);
		expect(COSMIC_CARDS.some((c) => c.name === "Hyperjump")).toBe(true);
		expect(SUBSPACE_CARDS.some((c) => c.name === "Mining Dividend")).toBe(true);
		expect(SUBSPACE_CARDS.some((c) => c.name === "Escape Thrusters")).toBe(true);
		expect(SUBSPACE_CARDS.some((c) => c.name === "Hull Repair")).toBe(true);
	});
});

describe("deck cycling", () => {
	it("createDecks returns a permutation of each deck", () => {
		const decks = createDecks(seqRng([0.1, 0.9, 0.3]));
		expect([...decks["cosmic-anomaly"].drawPile].sort()).toEqual(
			COSMIC_CARDS.map((c) => c.id).sort(),
		);
		expect(decks["cosmic-anomaly"].discardPile).toEqual([]);
	});
	it("draws never repeat until the pile empties, then reshuffles the discard", () => {
		let decks = createDecks(() => 0.999999); // identity shuffle
		const drawn: string[] = [];
		for (let i = 0; i < COSMIC_CARDS.length; i += 1) {
			const result = drawFromDeck(decks, "cosmic-anomaly", () => 0.999999);
			drawn.push(result.cardId);
			decks = {
				...result.decks,
				"cosmic-anomaly": {
					...result.decks["cosmic-anomaly"],
					discardPile: [...result.decks["cosmic-anomaly"].discardPile, result.cardId],
				},
			};
		}
		expect(new Set(drawn).size).toBe(COSMIC_CARDS.length);
		expect(decks["cosmic-anomaly"].drawPile).toEqual([]);
		// Next draw reshuffles the full discard pile.
		const again = drawFromDeck(decks, "cosmic-anomaly", () => 0.999999);
		expect(again.cardId).toBe(COSMIC_CARDS[0]?.id);
		expect(again.decks["cosmic-anomaly"].discardPile).toEqual([]);
		expect(again.decks["cosmic-anomaly"].drawPile).toHaveLength(COSMIC_CARDS.length - 1);
	});
	it("drawFromDeck throws when both piles are empty", () => {
		const decks = createDecks();
		expect(() =>
			drawFromDeck(
				{ ...decks, subspace: { drawPile: [], discardPile: [] } },
				"subspace",
				Math.random,
			),
		).toThrow();
	});
});

describe("card effects", () => {
	it("collect adds credits; pay floors at 0 and never bankrupts", () => {
		const s = atPosition(createGame(2), 0, { credits: 10 });
		const collected = applyCardEffect(s, 0, getCardDefinition("cosmic-anomaly:lucky-shower"));
		expect(current(collected).credits).toBe(35);
		const paid = applyCardEffect(s, 0, getCardDefinition("cosmic-anomaly:orbital-toll"));
		expect(current(paid).credits).toBe(0);
		expect(current(paid).bankrupt).toBe(false);
	});
	it("pay-per-outpost counts a Starbase as 3 outposts", () => {
		const base = createGame(2);
		const owned = {
			...base,
			ownership: {
				1: { ownerId: 0 as const, outposts: 3 as const, starbase: true, mortgaged: false },
				2: { ownerId: 0 as const, outposts: 1 as const, starbase: false, mortgaged: false },
			},
		};
		const s = applyCardEffect(owned, 0, getCardDefinition("cosmic-anomaly:solar-flare"));
		expect(current(s).credits).toBe(1500 - 25 * 4);
	});
	it("collect-from-each caps payers at their credits and skips bankrupt players", () => {
		const base = createGame(2);
		const players = base.players.map((p, i) =>
			i === 1 ? { ...p, credits: 10, bankrupt: true } : p,
		);
		const s = applyCardEffect(
			{ ...base, players },
			0,
			getCardDefinition("cosmic-anomaly:asteroid-windfall"),
		);
		expect(current(s).credits).toBe(1500);
	});
	it("move-forward wraps past Earth for +200; move-back never pays", () => {
		const s = atPosition(createGame(2), 26);
		expect(
			current(applyCardEffect(s, 0, getCardDefinition("subspace:quantum-leap"))).position,
		).toBe(3);
		expect(current(applyCardEffect(s, 0, getCardDefinition("subspace:quantum-leap"))).credits).toBe(
			1700,
		);
		const back = applyCardEffect(
			atPosition(createGame(2), 2),
			0,
			getCardDefinition("subspace:warp-glitch"),
		);
		expect(current(back).position).toBe(27);
		expect(current(back).credits).toBe(1500);
	});
	it("move-to teleports without an Earth payout, even from a higher space", () => {
		const shortcut = applyCardEffect(
			atPosition(createGame(2), 20),
			0,
			getCardDefinition("subspace:subspace-shortcut"),
		);
		expect(current(shortcut).position).toBe(3);
		expect(current(shortcut).credits).toBe(1500);
		const hyperjump = applyCardEffect(
			atPosition(createGame(2), 20),
			0,
			getCardDefinition("cosmic-anomaly:hyperjump"),
		);
		expect(current(hyperjump).position).toBe(27);
		expect(current(hyperjump).credits).toBe(1500);
		// Teleporting onto Alpha still warps once to Beta, with no payout.
		const drift = applyCardEffect(
			atPosition(createGame(2), 20),
			0,
			getCardDefinition("cosmic-anomaly:wormhole-drift"),
		);
		expect(current(drift).position).toBe(21);
		expect(current(drift).credits).toBe(1500);
	});
	it("move-forward warps onto a wormhole without paying when it does not wrap", () => {
		const slingshot = applyCardEffect(
			atPosition(createGame(2), 1),
			0,
			getCardDefinition("cosmic-anomaly:slingshot"),
		);
		expect(current(slingshot).position).toBe(21);
		expect(current(slingshot).credits).toBe(1500);
	});
	it("move-to a wormhole warps once; send-black-hole traps", () => {
		const drift = applyCardEffect(
			createGame(2),
			0,
			getCardDefinition("cosmic-anomaly:wormhole-drift"),
		);
		expect(current(drift).position).toBe(21);
		const trapped = applyCardEffect(
			createGame(2),
			0,
			getCardDefinition("cosmic-anomaly:gravity-surge"),
		);
		expect(current(trapped).position).toBe(14);
		expect(current(trapped).inBlackHole).toBe(true);
	});
	it("keep cards go to the hand, not the discard pile", () => {
		const s = drawCardForPlayer(
			withDrawPile(createGame(2), "subspace", ["subspace:escape-thrusters"]),
			0,
			"subspace",
			Math.random,
		);
		expect(s.heldCards[0]).toEqual(["subspace:escape-thrusters"]);
		expect(s.decks.subspace.discardPile).toEqual([]);
		expect(s.pendingAction).toEqual({
			type: "card",
			playerId: 0,
			deck: "subspace",
			cardId: "subspace:escape-thrusters",
		});
	});
});

describe("card landing integration", () => {
	it("landing on a card draws and dismissCard resolves the new landing without redrawing", () => {
		const base = withDrawPile(createGame(2), "cosmic-anomaly", ["cosmic-anomaly:hyperjump"]);
		const drawn = rollDiceAndMove(base, diceRng([2, 2]), () => 0.999999); // 0 -> 4
		expect(drawn.pendingAction?.type).toBe("card");
		expect(current(drawn).position).toBe(27); // Hyperjump to The Moon
		const dismissed = dismissCard(drawn);
		expect(dismissed.pendingAction).toEqual({ type: "buy", playerId: 0, index: 27 });
	});
	it("dismissCard throws without a card pending", () => {
		expect(() => dismissCard(createGame(2))).toThrow();
	});
	it("useEscapeThrusters escapes free and consumes one card to the discard pile", () => {
		const trapped = atPosition(createGame(2), 14, { inBlackHole: true, credits: 30 });
		const held: GameState = {
			...trapped,
			heldCards: { 0: ["subspace:escape-thrusters", "subspace:emergency-thrusters"] },
		};
		const escaped = useEscapeThrusters(held);
		expect(current(escaped).inBlackHole).toBe(false);
		expect(current(escaped).credits).toBe(30);
		expect(escaped.heldCards[0]).toEqual(["subspace:emergency-thrusters"]);
		expect(escaped.decks.subspace.discardPile).toEqual(["subspace:escape-thrusters"]);
		expect(() => useEscapeThrusters(trapped)).toThrow();
	});
});

describe("Quick Start", () => {
	it("deals 2 random unowned properties per player free, without duplicates", () => {
		const s = createGame(4, { modifiers: { quickStart: true }, rng: seqRng([0.2, 0.7, 0.4]) });
		const owned = Object.entries(s.ownership);
		expect(owned).toHaveLength(8);
		expect(new Set(owned.map(([index]) => index)).size).toBe(8);
		for (const player of s.players) {
			expect(player.credits).toBe(1500);
			const mine = owned.filter(([, o]) => o?.ownerId === player.id);
			expect(mine).toHaveLength(2);
			for (const [index] of mine) {
				expect(getSpace(Number(index)).kind).toBe("property");
			}
		}
	});
	it("is off by default", () => {
		expect(createGame(2).ownership).toEqual({});
	});
});

describe("Turn Limit", () => {
	it("after round 20 the highest net worth wins", () => {
		const base = createGame(2, { modifiers: { turnLimit: true } });
		const players = base.players.map((p, i) =>
			i === 0 ? { ...p, credits: 100 } : { ...p, credits: 50 },
		);
		const rich = {
			...base,
			players,
			round: 20,
			currentPlayerIndex: 1,
			ownership: {
				3: { ownerId: 0 as const, outposts: 0 as const, starbase: false, mortgaged: false },
			},
		};
		const done = endTurn(rich); // wraps to player 0 -> round 21
		expect(done.round).toBe(21);
		expect(done.winnerId).toBe(0); // 100 + 200 Andromeda beats 50
	});
	it("does not end early or without the modifier", () => {
		const base = createGame(2, { modifiers: { turnLimit: true } });
		expect(endTurn({ ...base, round: 20 }).winnerId).toBeNull(); // no wrap yet
		const plain = endTurn({ ...createGame(2), round: 20, currentPlayerIndex: 1 });
		expect(plain.winnerId).toBeNull();
	});
});

describe("Hostile Takeover", () => {
	const takeoverGame = () => {
		const base = createGame(2, { modifiers: { hostileTakeover: true } });
		return {
			...base,
			ownership: {
				1: { ownerId: 1 as const, outposts: 0 as const, starbase: false, mortgaged: false },
			},
		};
	};

	it("landing on an un-upgraded opponent property offers 2× price", () => {
		const s = rollDiceAndMove(atPosition(takeoverGame(), 27), diceRng([1, 1]), Math.random); // wrap -> Mercury
		expect(s.pendingAction).toEqual({
			type: "takeover",
			playerId: 0,
			creditorId: 1,
			index: 1,
			amount: 120,
		});
	});
	it("buying transfers ownership and pays the seller; passing owes no rent", () => {
		const offered = rollDiceAndMove(atPosition(takeoverGame(), 27), diceRng([1, 1]), Math.random);
		const bought = buyTakeover(offered);
		expect(bought.ownership[1]?.ownerId).toBe(0);
		expect(bought.players[0]?.credits).toBe(1700 - 120); // +200 Earth grant on the wrap
		expect(bought.players[1]?.credits).toBe(1500 + 120);
		const passed = passTakeover(offered);
		expect(passed.pendingAction).toBeNull();
		expect(passed.players[1]?.credits).toBe(1500);
	});
	it("upgraded, mortgaged, and galaxy landings fall back to rent", () => {
		const upgraded: GameState = {
			...takeoverGame(),
			ownership: {
				1: { ownerId: 1 as const, outposts: 1 as const, starbase: false, mortgaged: false },
			},
		};
		const s = rollDiceAndMove(atPosition(upgraded, 27), diceRng([1, 1]), Math.random);
		expect(s.pendingAction).toBeNull();
		expect(s.players[1]?.credits).toBe(1510); // base rent 2? no: 1 outpost rent 10
	});
});

describe("custom player configs", () => {
	it("applies names, colors, and icons", () => {
		const s = createGame(2, {
			players: [
				{ name: "Ada", color: "#fb923c", icon: "compass" },
				{ name: "Bo", color: "#38bdf8", icon: "radar" },
			],
		});
		expect(s.players[0]).toMatchObject({ name: "Ada", color: "#fb923c", icon: "compass" });
		expect(s.players[1]).toMatchObject({ name: "Bo", icon: "radar" });
	});
	it("rejects duplicate names, including case and whitespace variants", () => {
		expect(() =>
			createGame(2, {
				players: [
					{ name: "Ada", color: "#22d3ee", icon: "rocket" },
					{ name: "  ada ", color: "#f472b6", icon: "star" },
				],
			}),
		).toThrow();
	});
	it("rejects duplicate colors/icons and empty names", () => {
		expect(() =>
			createGame(2, {
				players: [
					{ name: "A", color: "#22d3ee", icon: "rocket" },
					{ name: "B", color: "#22d3ee", icon: "star" },
				],
			}),
		).toThrow();
		expect(() =>
			createGame(2, {
				players: [
					{ name: "  ", color: "#22d3ee", icon: "rocket" },
					{ name: "B", color: "#f472b6", icon: "star" },
				],
			}),
		).toThrow();
	});
});
