import { describe, expect, it } from "vitest";
import { resolveCard } from "./cardResolution";
import { beginCardDraw, getCard } from "./cards";
import { resolveLandingEconomy, resolveTakeover } from "./economy";
import { createGame } from "./game";
import type { GameModifiers, GameState, Ownership, Player } from "./types";

function seededRng(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (state * 1664525 + 1013904223) >>> 0;
		return state / 4294967296;
	};
}

function withPlayers(
	state: GameState,
	updates: Partial<Record<number, Partial<Player>>>,
): GameState {
	return {
		...state,
		players: state.players.map((player) => ({ ...player, ...updates[player.id] })),
	};
}

function withOwnership(state: GameState, index: number, entry: Ownership | null): GameState {
	return {
		...state,
		ownership: state.ownership.map((candidate, spaceIndex) =>
			spaceIndex === index ? entry : candidate,
		),
	};
}

function hostileState(
	credits0 = 1500,
	credits1 = 1500,
	entry: Ownership = { ownerId: 1, level: 0, mortgaged: false },
	modifiers: Partial<GameModifiers> = { hostileTakeover: true },
): GameState {
	const base = withPlayers(createGame(2, { rng: seededRng(3), modifiers }), {
		0: { credits: credits0 },
		1: { credits: credits1 },
	});
	return withOwnership(base, 1, entry);
}

describe("Hostile Takeover", () => {
	it("charges normal rent on an opponent planet when the modifier is off", () => {
		const next = resolveLandingEconomy(hostileState(1500, 1500, undefined, {}), 0, 1);
		expect(next.phase).toBe("awaiting-end-turn");
		expect(next.players[0].credits).toBe(1490);
		expect(next.players[1].credits).toBe(1510);
		expect(next.lastEvent).toMatchObject({ type: "rent", amount: 10, ownerId: 1 });
	});

	it("offers to seize an un-upgraded planet before rent", () => {
		const landing = resolveLandingEconomy(hostileState(), 0, 1);
		expect(landing.phase).toBe("takeover-decision");
		expect(landing.pendingPrompt).toEqual({ spaceIndex: 1, playerId: 0 });
		expect(landing.players[0].credits).toBe(1500);
		expect(landing.players[1].credits).toBe(1500);

		const accepted = resolveTakeover(landing, true);
		expect(accepted.phase).toBe("awaiting-end-turn");
		expect(accepted.pendingPrompt).toBeNull();
		expect(accepted.ownership[1]).toEqual({ ownerId: 0, level: 0, mortgaged: false });
		expect(accepted.players[0].credits).toBe(1380);
		expect(accepted.players[1].credits).toBe(1620);
		expect(accepted.lastEvent).toEqual({
			type: "takeover",
			playerId: 0,
			sellerId: 1,
			spaceIndex: 1,
			price: 120,
		});
	});

	it("charges rent exactly once when the takeover is declined", () => {
		const landing = resolveLandingEconomy(hostileState(), 0, 1);
		const declined = resolveTakeover(landing, false);
		expect(declined.phase).toBe("awaiting-end-turn");
		expect(declined.pendingPrompt).toBeNull();
		expect(declined.ownership[1]?.ownerId).toBe(1);
		expect(declined.players[0].credits).toBe(1490);
		expect(declined.players[1].credits).toBe(1510);
		expect(declined.lastEvent).toMatchObject({ type: "rent", amount: 10, ownerId: 1 });
	});

	it("offers the deal at exactly 2x base price and allows spending to zero", () => {
		const landing = resolveLandingEconomy(hostileState(120, 1500), 0, 1);
		expect(landing.phase).toBe("takeover-decision");
		const accepted = resolveTakeover(landing, true);
		expect(accepted.phase).toBe("awaiting-end-turn");
		expect(accepted.players[0].credits).toBe(0);
		expect(accepted.players[1].credits).toBe(1620);
		expect(accepted.ownership[1]?.ownerId).toBe(0);
	});

	it("skips the offer and charges normal rent when the buyer cannot afford 2x price", () => {
		const next = resolveLandingEconomy(hostileState(119, 1500), 0, 1);
		expect(next.phase).toBe("awaiting-end-turn");
		expect(next.pendingPrompt).toBeNull();
		expect(next.players[0].credits).toBe(109);
		expect(next.players[1].credits).toBe(1510);
		expect(next.ownership[1]?.ownerId).toBe(1);
	});

	it("falls back to rent exactly once if credits drop before accepting", () => {
		const landing = resolveLandingEconomy(hostileState(), 0, 1);
		const broke: GameState = withPlayers(landing, { 0: { credits: 50 } });
		const fallback = resolveTakeover(broke, true);
		expect(fallback.phase).toBe("awaiting-end-turn");
		expect(fallback.players[0].credits).toBe(40);
		expect(fallback.players[1].credits).toBe(1510);
		expect(fallback.ownership[1]?.ownerId).toBe(1);
		expect(fallback.lastEvent).toMatchObject({ type: "rent", amount: 10, ownerId: 1 });
	});

	it("does not offer a takeover on upgraded, mortgaged, owned, or galaxy spaces", () => {
		const upgraded = resolveLandingEconomy(
			hostileState(1500, 1500, { ownerId: 1, level: 1, mortgaged: false }),
			0,
			1,
		);
		expect(upgraded.phase).toBe("awaiting-end-turn");
		expect(upgraded.players[0].credits).toBe(1470);
		expect(upgraded.players[1].credits).toBe(1530);

		const mortgaged = resolveLandingEconomy(
			hostileState(1500, 1500, { ownerId: 1, level: 0, mortgaged: true }),
			0,
			1,
		);
		expect(mortgaged.phase).toBe("awaiting-end-turn");
		expect(mortgaged.players[0].credits).toBe(1500);

		const own = resolveLandingEconomy(
			hostileState(1500, 1500, { ownerId: 0, level: 0, mortgaged: false }),
			0,
			1,
		);
		expect(own.phase).toBe("upgrade-decision");

		const galaxyState = withOwnership(
			withPlayers(createGame(2, { rng: seededRng(15), modifiers: { hostileTakeover: true } }), {
				0: { credits: 1500 },
				1: { credits: 1500 },
			}),
			3,
			{ ownerId: 1, level: 0, mortgaged: false },
		);
		const galaxy = resolveLandingEconomy(galaxyState, 0, 3);
		expect(galaxy.phase).toBe("awaiting-end-turn");
		expect(galaxy.players[0].credits).toBe(1475);
		expect(galaxy.players[1].credits).toBe(1525);
	});

	it("applies to card-driven landings such as Hyperjump onto The Moon", () => {
		const base = withPlayers(
			createGame(2, { rng: seededRng(16), modifiers: { hostileTakeover: true } }),
			{ 0: { credits: 1500 }, 1: { credits: 1500 } },
		);
		const owned = withOwnership(base, 27, { ownerId: 1, level: 0, mortgaged: false });
		const card = getCard("hyperjump");
		if (!card) throw new Error("Missing hyperjump");
		const decks = {
			...owned.decks,
			[card.deck]: { drawPile: ["hyperjump"], discardPile: [] },
		};
		const waiting = beginCardDraw({ ...owned, decks }, 0, card.deck);
		const landing = resolveCard(waiting);
		expect(landing.phase).toBe("takeover-decision");
		expect(landing.pendingPrompt).toEqual({ spaceIndex: 27, playerId: 0 });
		expect(landing.lastMove?.to).toBe(27);
		const accepted = resolveTakeover(landing, true);
		expect(accepted.phase).toBe("awaiting-end-turn");
		expect(accepted.ownership[27]?.ownerId).toBe(0);
		expect(accepted.players[0].credits).toBe(700);
		expect(accepted.players[1].credits).toBe(2300);
		expect(accepted.lastEvent).toEqual({
			type: "takeover",
			playerId: 0,
			sellerId: 1,
			spaceIndex: 27,
			price: 800,
		});
	});
});
