/**
 * Milestone 3 — Fast-Pace Modifiers (docs/4-milestone-twists.md §2).
 * Quick Start dealing, Turn Limit resolution (net worth + tie-break), and Hostile
 * Takeover accept/decline/gates — pinned against the pure engine with seeded rng.
 */
import { describe, expect, it } from "vitest";
import { SPACES, spaceAt } from "./board";
import { isPurchasable } from "./economy";
import { acceptTakeover, createGame, declineTakeover, endTurn, rollDiceAndMove } from "./game";
import { mulberry32 } from "./rng";
import type { GameState, OwnedTile, PlayerCount, Rng, SpeedModifiers } from "./types";
import { STARTING_CREDITS } from "./types";

/** Rng yielding exact die faces in order (mid-bin so floor() is exact). */
function diceRng(faces: readonly number[]): Rng {
	let cursor = 0;
	return () => {
		const face = faces[cursor % faces.length];
		cursor += 1;
		if (face === undefined) {
			throw new Error("diceRng exhausted");
		}
		return (face - 1 + 0.5) / 6;
	};
}

const MODIFIERS: SpeedModifiers = {
	quickStart: false,
	turnLimit: false,
	hostileTakeover: false,
};

function modifiers(overrides: Partial<SpeedModifiers> = {}): SpeedModifiers {
	return { ...MODIFIERS, ...overrides };
}

/** Build a scenario state: roster via createGame, then position/credit/ownership overrides. */
function scenario(
	overrides: {
		modifiers?: SpeedModifiers;
		round?: number;
		phase?: GameState["phase"];
		currentPlayerIndex?: number;
		players?: readonly { position?: number; credits?: number; bankrupt?: boolean }[];
		ownership?: Record<number, OwnedTile>;
	},
	seed = 21,
): GameState {
	const base = createGame(
		(overrides.players?.length ?? 2) as PlayerCount,
		undefined,
		overrides.modifiers ?? MODIFIERS,
		mulberry32(seed),
	);
	const players = base.players.map((player, index) => {
		const override = overrides.players?.[index] ?? {};
		return {
			...player,
			position: override.position ?? player.position,
			credits: override.credits ?? player.credits,
			bankrupt: override.bankrupt ?? false,
		};
	});
	return {
		...base,
		players,
		ownership: overrides.ownership ?? {},
		round: overrides.round ?? base.round,
		phase: overrides.phase ?? base.phase,
		currentPlayerIndex: overrides.currentPlayerIndex ?? 0,
	};
}

describe("M3 Quick Start modifier", () => {
	it("deals 2 distinct unowned purchasable sectors to every commander", () => {
		const state = createGame(4, undefined, modifiers({ quickStart: true }), mulberry32(7));
		const owned = Object.entries(state.ownership);
		expect(owned).toHaveLength(8);
		const indices = new Set(owned.map(([key]) => Number(key)));
		expect(indices.size).toBe(8);
		for (const [key, ownedTile] of owned) {
			const space = spaceAt(Number(key));
			expect(isPurchasable(space)).toBe(true);
			expect(ownedTile.outposts).toBe(0);
			expect(ownedTile.mortgaged).toBe(false);
		}
		for (const player of state.players) {
			const held = owned.filter(([, ownedTile]) => ownedTile.ownerId === player.id);
			expect(held).toHaveLength(2);
			expect(player.credits).toBe(STARTING_CREDITS);
		}
		expect(state.log.some((line) => line.includes("Quick Start"))).toBe(true);
	});

	it("is deterministic per seed and skips dealing when disabled", () => {
		const a = createGame(2, undefined, modifiers({ quickStart: true }), mulberry32(7));
		const b = createGame(2, undefined, modifiers({ quickStart: true }), mulberry32(7));
		expect(a.ownership).toEqual(b.ownership);
		const plain = createGame(2, undefined, MODIFIERS, mulberry32(7));
		expect(Object.keys(plain.ownership)).toHaveLength(0);
		// Every purchasable sector on the board is a legal Quick Start target.
		const purchasable = SPACES.filter((space) => isPurchasable(space)).length;
		expect(purchasable).toBe(20);
	});
});

describe("M3 Turn Limit modifier", () => {
	it("ends the match when the round would pass 20 — highest net worth wins", () => {
		const state = scenario({
			modifiers: modifiers({ turnLimit: true }),
			round: 20,
			phase: "awaiting-end",
			players: [{ credits: 900 }, { credits: 1500 }],
			currentPlayerIndex: 1,
			ownership: { 1: { ownerId: 1, outposts: 0, mortgaged: false } }, // Mars, list 60
		});
		const next = endTurn(state);
		expect(next.winnerId).toBe(1); // 1500 + 60 > 900
		expect(next.phase).toBe("awaiting-end");
		expect(next.log.some((line) => line.includes("Turn Limit reached"))).toBe(true);
		expect(next.log.some((line) => line.includes("MISSION COMPLETE"))).toBe(true);
	});

	it("counts unmortgaged list prices only — built infrastructure is excluded", () => {
		const state = scenario({
			modifiers: modifiers({ turnLimit: true }),
			round: 20,
			phase: "awaiting-end",
			players: [{ credits: 1500 }, { credits: 1000 }],
			currentPlayerIndex: 1,
			// P0 holds The Moon (500) mortgaged + a Starbase (investment excluded):
			ownership: {
				27: { ownerId: 0, outposts: 4, mortgaged: true },
				26: { ownerId: 0, outposts: 3, mortgaged: false },
			},
		});
		const next = endTurn(state);
		// P0: 1500 + 440 (Gateway) = 1940 > P1: 1000.
		expect(next.winnerId).toBe(0);
	});

	it("breaks net-worth ties by lowest commander id and excludes the bankrupt", () => {
		const tie = scenario({
			modifiers: modifiers({ turnLimit: true }),
			round: 20,
			phase: "awaiting-end",
			players: [{ credits: 800 }, { credits: 800 }],
			currentPlayerIndex: 1,
		});
		expect(endTurn(tie).winnerId).toBe(0);

		const eliminated = scenario({
			modifiers: modifiers({ turnLimit: true }),
			round: 20,
			phase: "awaiting-end",
			players: [{ credits: 5000, bankrupt: true }, { credits: 10 }],
			currentPlayerIndex: 1,
		});
		expect(endTurn(eliminated).winnerId).toBe(1);
	});

	it("does not end the match before the limit (round 19 → 20 keeps playing)", () => {
		const state = scenario({
			modifiers: modifiers({ turnLimit: true }),
			round: 19,
			phase: "awaiting-end",
			currentPlayerIndex: 1,
		});
		const next = endTurn(state);
		expect(next.round).toBe(20);
		expect(next.winnerId).toBeNull();
		expect(next.phase).toBe("awaiting-roll");
	});

	it("leaves non-turn-limit matches running past round 20", () => {
		const state = scenario({ round: 20, phase: "awaiting-end", currentPlayerIndex: 1 });
		const next = endTurn(state);
		expect(next.round).toBe(21);
		expect(next.winnerId).toBeNull();
	});
});

describe("M3 Hostile Takeover modifier", () => {
	/** P0 rolls 3 from Sector 2 onto Mars (5, list 100) owned by P1. */
	function takeoverScenario(overrides: { credits?: number; owned?: OwnedTile } = {}): GameState {
		return scenario({
			modifiers: modifiers({ hostileTakeover: true }),
			players: [{ position: 2, credits: overrides.credits ?? STARTING_CREDITS }, {}],
			ownership: { 5: overrides.owned ?? { ownerId: 1, outposts: 0, mortgaged: false } },
		});
	}

	function landOnMars(state: GameState): GameState {
		return rollDiceAndMove(state, diceRng([1, 2])).state;
	}

	it("offers the takeover at 2× list when landing on an un-upgraded enemy planet", () => {
		const next = landOnMars(takeoverScenario());
		expect(next.prompt).toEqual({
			kind: "takeover",
			spaceIndex: 5,
			price: 200,
			ownerId: 1,
		});
		expect(next.phase).toBe("decision");
	});

	it("accept transfers the sector and pays the owner 2× list", () => {
		const offered = landOnMars(takeoverScenario());
		const next = acceptTakeover(offered);
		expect(next.ownership[5]?.ownerId).toBe(0);
		expect(next.ownership[5]).toEqual({ ownerId: 0, outposts: 0, mortgaged: false });
		expect(next.players[0]?.credits).toBe(STARTING_CREDITS - 200);
		expect(next.players[1]?.credits).toBe(STARTING_CREDITS + 200);
		expect(next.phase).toBe("awaiting-end");
		expect(next.log.some((line) => line.includes("seized Mars"))).toBe(true);
	});

	it("decline falls back to the normal rent path", () => {
		const offered = landOnMars(takeoverScenario());
		const next = declineTakeover(offered);
		// Mars base rent at 0 outposts = round(100/6) = 17 CR, no System Bonus.
		expect(next.players[0]?.credits).toBe(STARTING_CREDITS - 17);
		expect(next.players[1]?.credits).toBe(STARTING_CREDITS + 17);
		expect(next.phase).toBe("awaiting-end");
		expect(next.ownership[5]?.ownerId).toBe(1);
	});

	it("withholds the prompt when the buyout is unaffordable — rent resolves instead", () => {
		const next = landOnMars(takeoverScenario({ credits: 150 }));
		expect(next.prompt).toBeNull(); // 150 < 200 buyout; rent 17 is affordable.
		expect(next.phase).toBe("awaiting-end");
		expect(next.players[0]?.credits).toBe(133);
	});

	it("withholds the prompt on mortgaged or upgraded planets", () => {
		const mortgaged = landOnMars(
			takeoverScenario({ owned: { ownerId: 1, outposts: 0, mortgaged: true } }),
		);
		expect(mortgaged.prompt).toBeNull();
		expect(mortgaged.players[0]?.credits).toBe(STARTING_CREDITS); // no rent on mortgaged.

		const upgraded = landOnMars(
			takeoverScenario({ owned: { ownerId: 1, outposts: 1, mortgaged: false } }),
		);
		expect(upgraded.prompt).toBeNull();
		expect(upgraded.players[0]?.credits).toBe(STARTING_CREDITS - 83); // tier-1 rent (round(100/6×5)).
	});

	it("never offers galaxies — planets only", () => {
		const state = scenario({
			modifiers: modifiers({ hostileTakeover: true }),
			players: [{ position: 0 }, {}],
			ownership: { 3: { ownerId: 1, outposts: 0, mortgaged: false } }, // Andromeda
		});
		const next = rollDiceAndMove(state, diceRng([1, 2])).state; // lands on 3.
		expect(spaceAt(3).kind).toBe("galaxy");
		expect(next.prompt).toBeNull();
		// Galaxy rent with one owned galaxy = 25 CR.
		expect(next.players[0]?.credits).toBe(STARTING_CREDITS - 25);
	});

	it("rejects the takeover action when the offer is not pending", () => {
		expect(() => acceptTakeover(createGame(2))).toThrow(/phase/i);
		expect(() => declineTakeover(createGame(2))).toThrow(/phase/i);
	});
});
