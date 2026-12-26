import { describe, expect, it } from "vitest";
import { BOARD_INDEX_MAP } from "./board";
import {
	ANOMALY_CARDS,
	createCardsState,
	drawCard,
	shuffleIndices,
	TRANSMISSION_CARDS,
	useEscapeThrusters,
} from "./cards";
import { createGame, STARTING_CREDITS } from "./game";
import { createRng } from "./rng";
import type { GameState } from "./types";

/** Card spaces in ring order — used to place a player onto a deck's space. */
const ANOMALY_SPACES = [4, 18] as const;
const TRANSMISSION_SPACES = [11, 25] as const;

/** Build a fresh 2-player state with player 0 placed on `spaceIndex` (an anomaly or transmission space). */
function stateOnCardSpace(spaceIndex: number, credits = STARTING_CREDITS): GameState {
	const state = createGame(2, { credits: [credits, credits] });
	const nextPlayers = state.players.map((p) => ({ ...p }));
	nextPlayers[0] = { ...nextPlayers[0], position: spaceIndex };
	return { ...state, players: nextPlayers, currentPlayerIndex: 0 };
}

/** Force the deck to hold exactly `pickedIndex` on top (no shuffle), then draw. */
function stateForceCard(
	spaceIndex: number,
	pickedIndex: number,
	credits = STARTING_CREDITS,
): GameState {
	const space = BOARD_INDEX_MAP.get(spaceIndex);
	if (space?.type !== "card") throw new Error("fixture requires a card space");
	const deck = space.deck;
	const state = stateOnCardSpace(spaceIndex, credits);
	const cards = {
		...state.cards,
		[deck]: { deck: [pickedIndex], discard: [], shuffled: true },
	};
	return { ...state, cards };
}

describe("card deck definitions", () => {
	it("ships 14 cards per deck with unique ids and matching targets", () => {
		expect(ANOMALY_CARDS).toHaveLength(14);
		expect(TRANSMISSION_CARDS).toHaveLength(14);
		const anomalyIds = new Set(ANOMALY_CARDS.map((c) => c.id));
		const transmissionIds = new Set(TRANSMISSION_CARDS.map((c) => c.id));
		expect(anomalyIds.size).toBe(14);
		expect(transmissionIds.size).toBe(14);
		for (const card of [...ANOMALY_CARDS, ...TRANSMISSION_CARDS]) {
			expect(card.name.length).toBeGreaterThan(0);
			expect(card.summary.length).toBeGreaterThan(0);
			expect(card.description.length).toBeGreaterThan(0);
			expect(card.icon.length).toBeGreaterThan(0);
		}
	});
});

describe("createCardsState", () => {
	it("builds canonical unshuffled decks", () => {
		const cards = createCardsState();
		expect(cards.anomaly.deck).toEqual(ANOMALY_CARDS.map((_, i) => i));
		expect(cards.transmission.deck).toEqual(TRANSMISSION_CARDS.map((_, i) => i));
		expect(cards.anomaly.discard).toEqual([]);
		expect(cards.anomaly.shuffled).toBe(false);
	});
});

describe("shuffleIndices", () => {
	it("is deterministic for a given rng and returns a permutation", () => {
		const rng = createRng(42);
		const a = shuffleIndices([0, 1, 2, 3, 4, 5, 6, 7], rng);
		expect(a).toHaveLength(8);
		expect([...a].sort((x, y) => x - y)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
		const rng2 = createRng(42);
		expect(shuffleIndices([0, 1, 2, 3, 4, 5, 6, 7], rng2)).toEqual(a);
	});
});

describe("drawCard — cycling & reshuffling", () => {
	it("draws all 14 cards distinctly from one deck, then reshuffles from the discard pile", () => {
		const space = ANOMALY_SPACES[0];
		let state = stateOnCardSpace(space);
		const rng = createRng(1234);
		const drawn: string[] = [];
		for (let i = 0; i < 14; i++) {
			// Re-place the player on the card space before each draw (effects move them).
			const players = state.players.map((p) => ({ ...p }));
			players[0] = { ...players[0], position: space };
			state = { ...state, players };
			const result = drawCard(state, space, rng);
			if (!result.card) throw new Error("expected a card draw");
			drawn.push(result.card.id);
			state = result.state;
		}
		expect(new Set(drawn).size).toBe(14); // full deck, no repeats
		// One card is the keepable Escape Thrusters analog (anomaly deck has none) — in the anomaly deck, all 14 land in discard.
		expect(state.cards.anomaly.deck).toHaveLength(0);

		// Force the next draw to trigger a reshuffle and confirm it re-enters the cycle.
		const players = state.players.map((p) => ({ ...p }));
		players[0] = { ...players[0], position: space };
		state = { ...state, players };
		const next = drawCard(state, space, rng);
		if (!next.card) throw new Error("expected a reshuffled card draw");
		expect(drawn).toContain(next.card.id); // recycled from the reshuffled discard pile
	});

	it("is deterministic per seed", () => {
		const run = () => {
			let state = stateOnCardSpace(ANOMALY_SPACES[0]);
			const rng = createRng(777);
			const r1 = drawCard(state, ANOMALY_SPACES[0], rng);
			state = r1.state;
			const players = state.players.map((p) => ({ ...p }));
			players[0] = { ...players[0], position: ANOMALY_SPACES[0] };
			state = { ...state, players };
			const r2 = drawCard(state, ANOMALY_SPACES[0], rng);
			return [r1.card?.id, r2.card?.id];
		};
		expect(run()).toEqual(run());
	});

	it("never returns null while the discard pile has cards left", () => {
		let state = stateOnCardSpace(TRANSMISSION_SPACES[0]);
		const rng = createRng(99);
		for (let i = 0; i < 14; i++) {
			const players = state.players.map((p) => ({ ...p }));
			players[0] = { ...players[0], position: TRANSMISSION_SPACES[0] };
			state = { ...state, players };
			const result = drawCard(state, TRANSMISSION_SPACES[0], rng);
			expect(result.card).not.toBeNull();
			state = result.state;
		}
		// The keepable Escape Thrusters card was drawn exactly once (held, not discarded).
		const held = state.players[0].escapeThrusters;
		expect(held).toBeGreaterThanOrEqual(1);
	});
});

describe("drawCard — effects", () => {
	it("grants credits", () => {
		// mining-dividend: index 0, gain 100 CR
		const state = stateForceCard(TRANSMISSION_SPACES[0], 0);
		const result = drawCard(state, TRANSMISSION_SPACES[0], createRng(1));
		expect(result.card?.id).toBe("mining-dividend");
		expect(result.state.players[0].credits).toBe(state.players[0].credits + 100);
	});

	it("pays credits (clamped at zero)", () => {
		const state = stateForceCard(TRANSMISSION_SPACES[0], 2, 40); // hull-repair: index 2
		const result = drawCard(state, TRANSMISSION_SPACES[0], createRng(1));
		expect(result.card?.id).toBe("hull-repair");
		expect(result.state.players[0].credits).toBe(0); // 40 − min(40, 50)
	});

	it("pays per Outpost", () => {
		const state = stateForceCard(ANOMALY_SPACES[0], 1); // solar-flare
		const spaceIndex = 5; // Mars — owned with 2 outposts by player 0
		const withOwnership = {
			...state,
			ownership: {
				[spaceIndex]: { ownerId: 0, outposts: 2, starbase: false },
			},
		};
		const result = drawCard(withOwnership, ANOMALY_SPACES[0], createRng(1));
		expect(result.card?.id).toBe("solar-flare");
		expect(result.state.players[0].credits).toBe(STARTING_CREDITS - 50);
	});

	it("pays per Galaxy", () => {
		const state = stateForceCard(ANOMALY_SPACES[0], 6); // ion-storm
		const withOwnership = {
			...state,
			ownership: {
				3: { ownerId: 0, outposts: 0, starbase: false },
				10: { ownerId: 0, outposts: 0, starbase: false },
			},
		};
		const result = drawCard(withOwnership, ANOMALY_SPACES[0], createRng(1));
		expect(result.card?.id).toBe("ion-storm");
		expect(result.state.players[0].credits).toBe(STARTING_CREDITS - 60);
	});

	it("advances cells, granting +200 per Earth crossing", () => {
		const state = stateForceCard(ANOMALY_SPACES[0], 5); // warp-pulse: advance 4
		// Place the player at 26 (Orbital Gateway): advance 4 → 26→27→0→1→2, crossing Earth once.
		const playerAtPre = {
			...state,
			players: state.players.map((p) => (p.id === 0 ? { ...p, position: 26 } : p)),
		};
		const result = drawCard(playerAtPre, ANOMALY_SPACES[0], createRng(1));
		expect(result.card?.id).toBe("warp-pulse");
		expect(result.state.players[0].position).toBe(2);
		expect(result.state.players[0].credits).toBe(STARTING_CREDITS + 200);
	});

	it("moves back cells without Earth credits", () => {
		const state = stateForceCard(ANOMALY_SPACES[0], 2); // asteroid-field: back 4
		const withPosition = {
			...state,
			players: state.players.map((p) => (p.id === 0 ? { ...p, position: 2 } : p)),
		};
		const result = drawCard(withPosition, ANOMALY_SPACES[0], createRng(1));
		expect(result.card?.id).toBe("asteroid-field");
		expect(result.state.players[0].position).toBe(26); // 2 − 4 wraps around the ring
		expect(result.state.players[0].credits).toBe(STARTING_CREDITS);
	});

	it("moves directly into the Black Hole (Gravity Surge)", () => {
		const state = stateForceCard(ANOMALY_SPACES[0], 0); // gravity-surge
		const result = drawCard(state, ANOMALY_SPACES[0], createRng(1));
		expect(result.card?.id).toBe("gravity-surge");
		expect(result.state.players[0].position).toBe(14);
		expect(result.state.players[0].inBlackHole).toBe(true);
		expect(result.state.players[0].blackHoleTurns).toBe(0);
	});

	it("moves directly to The Moon (Hyperjump) — and clears any trap", () => {
		const state = stateForceCard(ANOMALY_SPACES[0], 3); // hyperjump
		const trapped = {
			...state,
			players: state.players.map((p) =>
				p.id === 0 ? { ...p, position: 14, inBlackHole: true, blackHoleTurns: 2 } : p,
			),
		};
		const result = drawCard(trapped, ANOMALY_SPACES[0], createRng(1));
		expect(result.card?.id).toBe("hyperjump");
		expect(result.state.players[0].position).toBe(27);
		expect(result.state.players[0].inBlackHole).toBe(false);
		expect(result.state.players[0].blackHoleTurns).toBe(0);
	});

	it("keeps the Escape Thrusters card out of the deck cycle permanently", () => {
		const state = stateForceCard(TRANSMISSION_SPACES[0], 1); // escape-thrusters
		const result = drawCard(state, TRANSMISSION_SPACES[0], createRng(1));
		expect(result.card?.id).toBe("escape-thrusters");
		expect(result.state.players[0].escapeThrusters).toBe(1);
		// The kept card never enters the discard pile and never reappears.
		expect(result.state.cards.transmission.discard).toHaveLength(0);
		expect(result.state.cards.transmission.deck).toHaveLength(0);
	});

	it("records the draw in the log and sets lastCard for the dialog", () => {
		const state = stateForceCard(TRANSMISSION_SPACES[0], 0);
		const result = drawCard(state, TRANSMISSION_SPACES[0], createRng(1));
		expect(result.state.lastCard?.card.id).toBe("mining-dividend");
		expect(result.state.lastCard?.player).toBe(0);
		expect(result.state.log.at(-1)?.text).toContain("Mining Dividend");
	});
});

describe("drawCard — no-ops & edge cases", () => {
	it("does nothing when the space is not a card space", () => {
		const state = stateOnCardSpace(ANOMALY_SPACES[0]);
		const result = drawCard(state, 1, createRng(1));
		expect(result.state).toBe(state);
		expect(result.card).toBeNull();
	});

	it("does nothing once the match is over", () => {
		const state = stateForceCard(ANOMALY_SPACES[0], 0);
		const over = { ...state, winnerIndex: 0 };
		const result = drawCard(over, ANOMALY_SPACES[0], createRng(1));
		expect(result.state).toBe(over);
	});

	it("does nothing for a bankrupt player", () => {
		const state = stateForceCard(ANOMALY_SPACES[0], 0);
		const bankrupt = {
			...state,
			players: state.players.map((p) => (p.id === 0 ? { ...p, bankrupt: true } : p)),
		};
		const result = drawCard(bankrupt, ANOMALY_SPACES[0], createRng(1));
		expect(result.state).toBe(bankrupt);
	});

	it("returns null when the deck is spent and the discard is empty", () => {
		const state = stateForceCard(ANOMALY_SPACES[0], 0);
		const spent: GameState = {
			...state,
			cards: {
				...state.cards,
				anomaly: { deck: [], discard: [], shuffled: true },
			},
		};
		const result = drawCard(spent, ANOMALY_SPACES[0], createRng(1));
		expect(result.card).toBeNull();
		expect(result.state).toBe(spent);
	});
});

describe("useEscapeThrusters", () => {
	it("frees a trapped player and consumes one thruster", () => {
		const state = stateOnCardSpace(14);
		const trapped: GameState = {
			...state,
			players: state.players.map((p) =>
				p.id === 0
					? { ...p, position: 14, inBlackHole: true, blackHoleTurns: 2, escapeThrusters: 2 }
					: p,
			),
		};
		const result = useEscapeThrusters(trapped, 0);
		expect(result.players[0].inBlackHole).toBe(false);
		expect(result.players[0].blackHoleTurns).toBe(0);
		expect(result.players[0].escapeThrusters).toBe(1);
		expect(result.log.at(-1)?.text).toContain("Escape Thrusters");
	});

	it("is a no-op for an untrapped player or a player with no thrusters", () => {
		const state = stateOnCardSpace(14);
		const free: GameState = {
			...state,
			players: state.players.map((p) =>
				p.id === 0 ? { ...p, position: 3, inBlackHole: false, escapeThrusters: 2 } : p,
			),
		};
		expect(useEscapeThrusters(free, 0)).toBe(free);
		const noThrusters: GameState = {
			...state,
			players: state.players.map((p) =>
				p.id === 0
					? { ...p, position: 14, inBlackHole: true, blackHoleTurns: 1, escapeThrusters: 0 }
					: p,
			),
		};
		expect(useEscapeThrusters(noThrusters, 0)).toBe(noThrusters);
	});

	it("is a no-op for a bankrupt player or after the match is over", () => {
		const state = stateOnCardSpace(14);
		const bankrupt: GameState = {
			...state,
			players: state.players.map((p) =>
				p.id === 0 ? { ...p, inBlackHole: true, escapeThrusters: 1, bankrupt: true } : p,
			),
		};
		expect(useEscapeThrusters(bankrupt, 0)).toBe(bankrupt);
		const over: GameState = { ...state, winnerIndex: 0 };
		expect(useEscapeThrusters(over, 0)).toBe(over);
	});
});
