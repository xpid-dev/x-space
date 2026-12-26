import { describe, expect, it } from "vitest";
import { computeLanding, netWorth, takeoverProperty, turnLimitWinner } from "./economy";
import { createGame, endTurn, rollDiceAndMove } from "./game";
import { defaultPlayerConfig, normalizePlayerConfigs } from "./setup";
import type { GameState, Player } from "./types";

const roll = (a: number, b: number) => () => [a, b] as [number, number];
const zeroRng = () => 0;

function withPlayers(state: GameState, patches: Partial<Player>[]): GameState {
	return { ...state, players: state.players.map((p, i) => ({ ...p, ...(patches[i] ?? {}) })) };
}

describe("normalizePlayerConfigs", () => {
	it("returns distinct defaults when no configs are given", () => {
		expect(normalizePlayerConfigs(undefined, 3)).toEqual([
			defaultPlayerConfig(0),
			defaultPlayerConfig(1),
			defaultPlayerConfig(2),
		]);
	});

	it("trims, caps at 16 chars, and falls back on empty names", () => {
		const [a, b] = normalizePlayerConfigs(
			[
				{
					name: "  Ada Lovelace-ExtraLong  ",
					color: "#22d3ee",
					icon: "rocket",
					controller: "human",
					aiProfile: null,
				},
				{ name: "   ", color: "#f472b6", icon: "satellite", controller: "human", aiProfile: null },
			],
			2,
		);
		expect(a?.name).toBe("Ada Lovelace-Ext");
		expect(b?.name).toBe("Vega");
	});

	it("dedupes case-insensitively with numeric suffixes, staying within the cap", () => {
		const names = normalizePlayerConfigs(
			[
				{ name: "Nova", color: "#22d3ee", icon: "rocket", controller: "human", aiProfile: null },
				{ name: "NOVA", color: "#f472b6", icon: "satellite", controller: "human", aiProfile: null },
				{ name: "nova", color: "#fbbf24", icon: "orbiter", controller: "human", aiProfile: null },
			],
			3,
		).map((c) => c.name);
		expect(names).toEqual(["Nova", "NOVA 2", "nova 3"]); // dedupe is case-insensitive, casing preserved
		const long = normalizePlayerConfigs(
			[
				{
					name: "1234567890123456",
					color: "#22d3ee",
					icon: "rocket",
					controller: "human",
					aiProfile: null,
				},
				{
					name: "1234567890123456",
					color: "#f472b6",
					icon: "satellite",
					controller: "human",
					aiProfile: null,
				},
			],
			2,
		).map((c) => c.name);
		expect(long[1]).toHaveLength(16);
		expect(long[1]).toMatch(/ 2$/);
	});

	it("defaults seats to Human, validates AI profiles, and forces human profiles to null", () => {
		const normalized = normalizePlayerConfigs(
			[
				{
					name: "Bot",
					color: "#22d3ee",
					icon: "rocket",
					controller: "ai",
					aiProfile: "aggressive",
				},
				{
					name: "Bad",
					color: "#f472b6",
					icon: "satellite",
					controller: "ai",
					aiProfile: "reckless" as never,
				},
				{
					name: "Mixed",
					color: "#fbbf24",
					icon: "orbiter",
					controller: "human",
					aiProfile: "aggressive",
				},
				{
					name: "Odd",
					color: "#a3e635",
					icon: "comet",
					controller: "robot" as never,
					aiProfile: "aggressive",
				},
			],
			4,
		);
		expect(normalized.map((c) => [c.controller, c.aiProfile])).toEqual([
			["ai", "aggressive"],
			["ai", "conservative"],
			["human", null],
			["human", null],
		]);
	});

	it("falls back on unknown colors/icons and pads or truncates to playerCount", () => {
		const padded = normalizePlayerConfigs(
			[
				{
					name: "Solo",
					color: "#123456",
					icon: "spaceship" as never,
					controller: "human",
					aiProfile: null,
				},
			],
			3,
		);
		expect(padded).toHaveLength(3);
		expect(padded[0]).toMatchObject({ name: "Solo", color: "#22d3ee", icon: "rocket" });
		expect(padded[1]?.name).toBe("Vega");
		expect(normalizePlayerConfigs(undefined, 2)).toHaveLength(2);
	});
});

describe("Quick Start", () => {
	it("deals 2 distinct free properties per player", () => {
		const state = createGame(3, undefined, { rng: zeroRng, modifiers: { quickStart: true } });
		expect(Object.keys(state.properties)).toHaveLength(6);
		const byPlayer = [0, 1, 2].map((id) =>
			Object.values(state.properties).filter((p) => p.ownerId === id),
		);
		for (const holdings of byPlayer) {
			expect(holdings).toHaveLength(2);
			expect(holdings.every((p) => p.tier === 0 && !p.mortgaged)).toBe(true);
		}
		expect(state.players.map((p) => p.credits)).toEqual([1500, 1500, 1500]);
	});

	it("is off by default", () => {
		expect(createGame(2).properties).toEqual({});
	});

	it("respects custom names, colors, and icons", () => {
		const state = createGame(2, undefined, {
			players: [
				{ name: "Zed", color: "#c084fc", icon: "probe", controller: "human", aiProfile: null },
				{ name: "Mia", color: "#fb7185", icon: "starship", controller: "human", aiProfile: null },
			],
		});
		expect(state.players.map((p) => [p.name, p.color, p.icon])).toEqual([
			["Zed", "#c084fc", "probe"],
			["Mia", "#fb7185", "starship"],
		]);
	});
});

describe("Turn Limit", () => {
	function atRound(state: GameState, round: number, modifiers = { turnLimit: true }): GameState {
		return {
			...state,
			round,
			modifiers: { quickStart: false, turnLimit: modifiers.turnLimit, hostileTakeover: false },
		};
	}

	it("increments round only when the turn wraps past player 0", () => {
		let state = createGame(2, undefined, { modifiers: { turnLimit: true } });
		state = endTurn(state);
		expect(state.round).toBe(1);
		state = endTurn(state);
		expect(state.round).toBe(2);
	});

	it("increments round when wrapping past a bankrupt player 0", () => {
		const state = withPlayers(createGame(3, undefined, { modifiers: { turnLimit: true } }), [
			{ bankrupt: true },
		]);
		const next = endTurn({ ...state, currentPlayerIndex: 2 });
		expect(next.currentPlayerIndex).toBe(1); // skips bankrupt player 0
		expect(next.round).toBe(2);
	});

	it("netWorth counts credits + prices, mortgaged at half", () => {
		let state = createGame(2, undefined, { rng: zeroRng });
		state = {
			...state,
			properties: {
				5: { ownerId: 0, tier: 2, mortgaged: false },
				3: { ownerId: 0, tier: 0, mortgaged: true },
			} as GameState["properties"],
		};
		expect(netWorth(state, 0)).toBe(1500 + 100 + 100); // Andromeda ¢200 mortgaged → ¢100
	});

	it("picks the highest net worth only after 20 full rounds, tie to lowest index", () => {
		const base = createGame(2, undefined, { rng: zeroRng });
		expect(turnLimitWinner(atRound(base, 20))).toBeNull();
		expect(turnLimitWinner(atRound(base, 21))).toBe(0); // tie → lowest index
		const richer = withPlayers(atRound(base, 21), [{}, { credits: 1600 }]);
		expect(turnLimitWinner(richer)).toBe(1);
		expect(turnLimitWinner(atRound(base, 21, { turnLimit: false }))).toBeNull();
	});

	it("endTurn stops advancing once the Turn Limit winner is decided", () => {
		const state = atRound(createGame(2, undefined, { rng: zeroRng }), 21);
		const next = endTurn(state);
		expect(next.currentPlayerIndex).toBe(0);
		expect(next.dice).toBeNull();
	});

	it("rollDiceAndMove still offers landings at round 21 when turnLimitWinner is computed by the view", () => {
		const { result } = rollDiceAndMove(atRound(createGame(2), 21), roll(3, 2));
		expect(result.landing.kind).toBe("buy");
	});
});

describe("Hostile Takeover", () => {
	function takeoverSetup(patch: Partial<Player> = {}, props: GameState["properties"] = {}) {
		return {
			...createGame(2, undefined, { modifiers: { hostileTakeover: true }, rng: zeroRng }),
			currentPlayerIndex: 1,
			players: withPlayers(
				createGame(2, undefined, { modifiers: { hostileTakeover: true }, rng: zeroRng }),
				[{}, { position: 5, credits: 1500, ...patch }],
			).players,
			properties: props,
		};
	}

	it("offers takeover at 2x price on an un-upgraded opponent planet and transfers it", () => {
		const state = takeoverSetup({}, { 5: { ownerId: 0, tier: 0, mortgaged: false } });
		expect(computeLanding(state, 1)).toEqual({
			kind: "takeover",
			spaceIndex: 5,
			ownerId: 0,
			price: 200,
		});
		const { state: next, ok } = takeoverProperty(state, 1, 5);
		expect(ok).toBe(true);
		expect(next.properties[5]).toEqual({ ownerId: 1, tier: 0, mortgaged: false });
		expect(next.players[1]?.credits).toBe(1300);
		expect(next.players[0]?.credits).toBe(1700);
	});

	it("falls back to rent when upgraded, mortgaged, unaffordable, a Galaxy, or disabled", () => {
		const upgraded = takeoverSetup({}, { 5: { ownerId: 0, tier: 1, mortgaged: false } });
		expect(computeLanding(upgraded, 1)).toEqual({
			kind: "rent",
			spaceIndex: 5,
			ownerId: 0,
			amount: 30,
		});
		const mortgaged = takeoverSetup({}, { 5: { ownerId: 0, tier: 0, mortgaged: true } });
		expect(computeLanding(mortgaged, 1)).toEqual({ kind: "none" });
		const poor = takeoverSetup({ credits: 150 }, { 5: { ownerId: 0, tier: 0, mortgaged: false } });
		expect(computeLanding(poor, 1)).toEqual({ kind: "rent", spaceIndex: 5, ownerId: 0, amount: 6 });
		const galaxy = takeoverSetup({}, { 3: { ownerId: 0, tier: 0, mortgaged: false } });
		const galaxyState = {
			...galaxy,
			players: galaxy.players.map((p, i) => (i === 1 ? { ...p, position: 3 } : p)),
		};
		expect(computeLanding(galaxyState, 1)).toEqual({
			kind: "rent",
			spaceIndex: 3,
			ownerId: 0,
			amount: 25,
		});
		const disabled = {
			...createGame(2),
			currentPlayerIndex: 1,
			players: withPlayers(createGame(2), [{}, { position: 5 }]).players,
			properties: { 5: { ownerId: 0, tier: 0, mortgaged: false } } as GameState["properties"],
		};
		expect(computeLanding(disabled, 1)).toEqual({
			kind: "rent",
			spaceIndex: 5,
			ownerId: 0,
			amount: 6,
		});
	});

	it("takeoverProperty re-validates and rejects ineligible targets", () => {
		const upgraded = takeoverSetup({}, { 5: { ownerId: 0, tier: 2, mortgaged: false } });
		expect(takeoverProperty(upgraded, 1, 5).ok).toBe(false);
		const own = takeoverSetup({}, { 5: { ownerId: 1, tier: 0, mortgaged: false } });
		expect(takeoverProperty(own, 1, 5).ok).toBe(false);
		const poor = takeoverSetup({ credits: 100 }, { 5: { ownerId: 0, tier: 0, mortgaged: false } });
		expect(takeoverProperty(poor, 1, 5).ok).toBe(false);
		const off = {
			...createGame(2),
			currentPlayerIndex: 1,
			properties: { 5: { ownerId: 0, tier: 0, mortgaged: false } } as GameState["properties"],
		};
		expect(takeoverProperty(off, 1, 5).ok).toBe(false);
		expect(
			takeoverProperty(takeoverSetup({}, { 5: { ownerId: 0, tier: 0, mortgaged: false } }), 0, 5)
				.ok,
		).toBe(false);
	});
});
