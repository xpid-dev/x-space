import { describe, expect, it } from "vitest";
import { upgradeProperty } from "./economy";
import { createGame, rollDiceAndMove } from "./game";
import type { DiceRoll, GameState, Ownership, Player, UpgradeLevel } from "./types";

function own(ownerId: number, level: UpgradeLevel = 0, mortgaged = false): Ownership {
	return { ownerId, level, mortgaged };
}

function stateWith(options: {
	ownership?: Record<number, Ownership>;
	players?: Partial<Player>[];
	currentPlayerIndex?: number;
}): GameState {
	const base = createGame(2);
	return {
		...base,
		currentPlayerIndex: options.currentPlayerIndex ?? 0,
		ownership: base.ownership.map((entry, index) => options.ownership?.[index] ?? entry),
		players: base.players.map((player, index) => ({
			...player,
			...(options.players?.[index] ?? {}),
		})),
	};
}

function roll(state: GameState, dice: DiceRoll): GameState {
	return rollDiceAndMove(state, { dice });
}

describe("on-landing upgrades", () => {
	function ownVenus(
		level: UpgradeLevel,
		extra: { credits?: number; pair?: boolean; mortgaged?: boolean } = {},
	): GameState {
		const ownership: Record<number, Ownership> = { 2: own(0, level, extra.mortgaged) };
		if (extra.pair) ownership[1] = own(0);
		return stateWith({
			ownership,
			players: [{ credits: extra.credits ?? 1500 }],
		});
	}

	it("prompts on an owned planet and stays for multiple builds", () => {
		const state = ownVenus(0);
		const rolled = roll(state, [1, 1]);
		expect(rolled.phase).toBe("upgrade-decision");
		expect(rolled.pendingPrompt).toEqual({ spaceIndex: 2, playerId: 0 });
		const built = upgradeProperty(rolled, true);
		expect(built.ownership[2]).toMatchObject({ level: 1, ownerId: 0 });
		expect(built.players[0].credits).toBe(1470);
		expect(built.phase).toBe("upgrade-decision");
		expect(built.lastEvent).toEqual({
			type: "upgrade",
			playerId: 0,
			spaceIndex: 2,
			level: 1,
			cost: 30,
		});
	});

	it("caps a planet without its pair at 3 Outposts and ends the prompt", () => {
		let state = roll(ownVenus(0), [1, 1]);
		state = upgradeProperty(state, true);
		state = upgradeProperty(state, true);
		state = upgradeProperty(state, true);
		expect(state.ownership[2]?.level).toBe(3);
		expect(state.phase).toBe("awaiting-end-turn");
		expect(state.pendingPrompt).toBeNull();
		expect(state.players[0].credits).toBe(1500 - 3 * 30);
		expect(upgradeProperty(state, true)).toBe(state);
	});

	it("unlocks and builds the Starbase only with the complete pair", () => {
		let state = roll(ownVenus(3), [1, 1]);
		expect(state.phase).toBe("awaiting-end-turn");
		expect(upgradeProperty(state, true)).toBe(state);

		state = roll(ownVenus(3, { pair: true }), [1, 1]);
		expect(state.phase).toBe("upgrade-decision");
		state = upgradeProperty(state, true);
		expect(state.ownership[2]?.level).toBe(4);
		expect(state.phase).toBe("awaiting-end-turn");
		expect(state.players[0].credits).toBe(1500 - 30);
	});

	it("skips the prompt for mortgaged, maxed, galaxy, and unaffordable cases", () => {
		expect(roll(ownVenus(0, { mortgaged: true }), [1, 1]).phase).toBe("awaiting-end-turn");
		expect(roll(ownVenus(4, { pair: true }), [1, 1]).phase).toBe("awaiting-end-turn");
		expect(roll(ownVenus(0, { credits: 10 }), [1, 1]).phase).toBe("awaiting-end-turn");

		const galaxy = stateWith({ ownership: { 3: own(0) } });
		const onGalaxy = roll(galaxy, [1, 2]);
		expect(onGalaxy.phase).toBe("awaiting-end-turn");
		expect(onGalaxy.pendingPrompt).toBeNull();
	});

	it("declines an upgrade and rejects invalid build transitions", () => {
		const rolled = roll(ownVenus(0), [1, 1]);
		const declined = upgradeProperty(rolled, false);
		expect(declined.phase).toBe("awaiting-end-turn");
		expect(declined.ownership[2]?.level).toBe(0);
		expect(declined.players[0].credits).toBe(1500);

		const broke: GameState = {
			...rolled,
			players: rolled.players.map((player, index) =>
				index === 0 ? { ...player, credits: 0 } : player,
			),
		};
		expect(upgradeProperty(broke, true)).toBe(broke);
		expect(upgradeProperty(declined, true)).toBe(declined);
	});
});
