/**
 * M6 AI decision-engine tests: every branch of `chooseAiAction` per profile,
 * determinism under a seeded roller, profile divergence on identical states,
 * purity of both the chooser and the `applyAiAction` dispatcher, and the
 * createGame seat-control defaults. Zero Svelte/DOM imports (engine purity).
 */
import { describe, expect, it } from "vitest";
import {
	AI_PROFILE_META,
	AI_PROFILES,
	applyAiAction,
	chooseAiAction,
	type LiquidationMove,
} from "./ai";
import { commitPendingCard } from "./cards";
import { resolveLanding } from "./economy";
import { createGame, endTurn } from "./game";
import type { AiProfileId, GameState, Holding, Player, SeatController } from "./types";

/** Deterministic LCG (same family as the engine fallback / balance sims). */
function lcg(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
		return state / 4294967296;
	};
}

function active(game: GameState): Player {
	const player = game.players[game.currentPlayerIndex];
	if (!player) throw new Error("no active commander");
	return player;
}

/**
 * ownership is Readonly on GameState (engine never mutates); the test
 * fixture owns its own GameState, so we write through a mutable cast.
 */
function claim(game: GameState, tile: number, ownerId: number, patch?: Partial<Holding>): void {
	const next = { ...game.ownership } as Record<number, Holding>;
	next[tile] = { ownerId, outposts: 0, starbase: false, mortgaged: false, ...patch };
	(game as { ownership: Record<number, Holding> }).ownership = next;
}

function patchPlayer(game: GameState, seat: number, patch: Partial<Player>): void {
	const player = game.players[seat];
	if (!player) throw new Error("missing seat");
	Object.assign(player, patch);
}

function seatControl(
	game: GameState,
	seat: number,
	controller: SeatController,
	profile: AiProfileId | null,
): void {
	patchPlayer(game, seat, { controller, aiProfile: profile });
}

function aiGame(profile: AiProfileId, seats = 2): GameState {
	const game = createGame(seats);
	for (let i = 0; i < seats; i += 1) {
		seatControl(
			game,
			i,
			"ai",
			i === 0 ? profile : profile === "conservative" ? "aggressive" : "conservative",
		);
	}
	return game;
}

function snapshot(game: GameState): string {
	return JSON.stringify(game);
}

describe("chooseAiAction — rolling phase", () => {
	it("rolls when no dice are pending and ends the turn otherwise", () => {
		const game = aiGame("conservative");
		expect(chooseAiAction(game, lcg(1))).toEqual({ kind: "roll" });
		game.lastRoll = { d1: 3, d2: 4 };
		expect(chooseAiAction(game, lcg(1))).toEqual({ kind: "endTurn" });
	});

	it("never mutates the state it reads", () => {
		const game = aiGame("aggressive");
		game.lastRoll = { d1: 2, d2: 2 };
		const before = snapshot(game);
		chooseAiAction(game, lcg(7));
		expect(snapshot(game)).toBe(before);
	});
});

describe("chooseAiAction — Black Hole escape", () => {
	function trapped(profile: AiProfileId, credits: number, thrusters: number): GameState {
		const game = aiGame(profile);
		patchPlayer(game, 0, {
			credits,
			escapeThrusters: thrusters,
			inBlackHole: true,
			blackHoleTurns: 1,
		});
		game.phase = "awaitingBlackHoleChoice";
		game.lastRoll = { d1: 2, d2: 3 };
		return game;
	}

	it("fires kept thrusters first for every profile (free escape dominates)", () => {
		expect(chooseAiAction(trapped("conservative", 500, 1), lcg(1))).toEqual({
			kind: "blackHole",
			choice: "thruster",
		});
		expect(chooseAiAction(trapped("aggressive", 10, 2), lcg(1))).toEqual({
			kind: "blackHole",
			choice: "thruster",
		});
	});

	it("diverges on fuel-vs-hold: the conservative holds under its buffer", () => {
		// 100 CR: aggressive burns (buffer 0), conservative holds (buffer 120).
		expect(chooseAiAction(trapped("aggressive", 100, 0), lcg(1))).toEqual({
			kind: "blackHole",
			choice: "fuel",
		});
		expect(chooseAiAction(trapped("conservative", 100, 0), lcg(1))).toEqual({
			kind: "blackHole",
			choice: "hold",
		});
	});

	it("holds when even the fuel cost is out of reach (auto-pay handles turn 3)", () => {
		expect(chooseAiAction(trapped("aggressive", 30, 0), lcg(1))).toEqual({
			kind: "blackHole",
			choice: "hold",
		});
		expect(chooseAiAction(trapped("conservative", 400, 0), lcg(1))).toEqual({
			kind: "blackHole",
			choice: "fuel",
		});
	});
});

describe("chooseAiAction — card phase", () => {
	it("returns the non-decision card pacing beat for both profiles", () => {
		const game = aiGame("conservative");
		game.phase = "awaitingCard";
		patchPlayer(game, 0, { pos: 4 });
		expect(chooseAiAction(game, lcg(1))).toEqual({ kind: "card" });
	});
});

describe("chooseAiAction — Buy / Pass", () => {
	function landing(profile: AiProfileId, tile: number, credits: number): GameState {
		const game = aiGame(profile);
		patchPlayer(game, 0, { pos: tile, credits });
		game.phase = "awaitingLandingAction";
		game.lastRoll = { d1: 3, d2: 3 };
		return game;
	}

	it("diverges on a mid-price solo sector: conservative passes, aggressive buys", () => {
		// Saturn (15) costs 220; 300 CR clears aggressive's 60 reserve, not the
		// conservative's 240.
		expect(chooseAiAction(landing("conservative", 15, 300), lcg(1))).toEqual({
			kind: "landing",
			choice: "pass",
		});
		expect(chooseAiAction(landing("aggressive", 15, 300), lcg(1))).toEqual({
			kind: "landing",
			choice: "buy",
		});
	});

	it("buys pair completions at the tighter pair reserve", () => {
		// Seat 0 already holds Titan (16, ringed-sector); Saturn (15) completes.
		const game = landing("conservative", 15, 320);
		claim(game, 16, 0);
		expect(chooseAiAction(game, lcg(1))).toEqual({ kind: "landing", choice: "buy" });
		// 90 CR pair reserve: 300 < 220 + 90 → pass.
		const poor = landing("conservative", 15, 300);
		claim(poor, 16, 0);
		expect(chooseAiAction(poor, lcg(1))).toEqual({ kind: "landing", choice: "pass" });
	});

	it("adds the Galaxy speculation premium until the first gate is owned", () => {
		// Andromeda (3) costs 200; 500 CR.
		expect(chooseAiAction(landing("conservative", 3, 500), lcg(1))).toEqual({
			kind: "landing",
			choice: "pass",
		}); // 200 + 240 + 120 > 500
		expect(chooseAiAction(landing("aggressive", 3, 500), lcg(1))).toEqual({
			kind: "landing",
			choice: "buy",
		});
		// Owning a gate first removes the premium for conservative.
		const gated = landing("conservative", 3, 500);
		claim(gated, 10, 0);
		expect(chooseAiAction(gated, lcg(1))).toEqual({ kind: "landing", choice: "buy" });
	});

	it("never buys what the reserve cannot cover at any profile", () => {
		// Orbital Gateway (26) costs 350: 380 < 350 + 60, 420 clears it.
		expect(chooseAiAction(landing("aggressive", 26, 380), lcg(1))).toEqual({
			kind: "landing",
			choice: "pass",
		});
		expect(chooseAiAction(landing("aggressive", 26, 420), lcg(1))).toEqual({
			kind: "landing",
			choice: "buy",
		});
	});
});

describe("chooseAiAction — on-landing upgrades", () => {
	function ownTile(profile: AiProfileId, credits: number, outposts: number): GameState {
		const game = aiGame(profile);
		patchPlayer(game, 0, { pos: 15, credits });
		game.phase = "awaitingLandingAction";
		claim(game, 15, 0, { outposts });
		claim(game, 16, 0);
		return game;
	}

	it("builds an outpost while the reserve stays safe; conservative skips sooner", () => {
		// Outpost at Saturn costs 55; 250 CR leaves 195 — under the 200 reserve.
		expect(chooseAiAction(ownTile("conservative", 250, 0), lcg(1))).toEqual({
			kind: "landing",
			choice: "skipUpgrade",
		});
		expect(chooseAiAction(ownTile("aggressive", 250, 0), lcg(1))).toEqual({
			kind: "landing",
			choice: "build",
			tier: "outpost",
		});
		expect(chooseAiAction(ownTile("conservative", 260, 0), lcg(1))).toEqual({
			kind: "landing",
			choice: "build",
			tier: "outpost",
		});
	});

	it("crowns the Starbase only over the deep reserve (profile divergence)", () => {
		// Starbase at Saturn costs 110; 400 CR leaves 290 — under 340.
		expect(chooseAiAction(ownTile("conservative", 400, 3), lcg(1))).toEqual({
			kind: "landing",
			choice: "skipUpgrade",
		});
		expect(chooseAiAction(ownTile("aggressive", 400, 3), lcg(1))).toEqual({
			kind: "landing",
			choice: "build",
			tier: "starbase",
		});
		// 500 CR: conservative clears 110 + 340 = 450.
		expect(chooseAiAction(ownTile("conservative", 500, 3), lcg(1))).toEqual({
			kind: "landing",
			choice: "build",
			tier: "starbase",
		});
	});

	it("skips when nothing is buildable or affordable", () => {
		expect(chooseAiAction(ownTile("aggressive", 10, 0), lcg(1))).toEqual({
			kind: "landing",
			choice: "skipUpgrade",
		});
	});
});

describe("chooseAiAction — Hostile Takeover", () => {
	function takeoverState(profile: AiProfileId, credits: number, partnerOwned: boolean): GameState {
		const game = createGame(2, { modifiers: { hostileTakeover: true } });
		seatControl(game, 0, "ai", profile);
		seatControl(game, 1, "ai", profile === "conservative" ? "aggressive" : "conservative");
		patchPlayer(game, 0, { pos: 15, credits });
		game.phase = "awaitingLandingAction";
		game.lastRoll = { d1: 4, d2: 3 };
		claim(game, 15, 1);
		if (partnerOwned) claim(game, 16, 0);
		return game;
	}

	it("conservative declines open bids; aggressive takes them when liquid", () => {
		// Saturn 220 → offer 440. 560 CR leaves 120.
		expect(chooseAiAction(takeoverState("conservative", 560, false), lcg(1))).toEqual({
			kind: "landing",
			choice: "declineTakeover",
		});
		expect(chooseAiAction(takeoverState("aggressive", 560, false), lcg(1))).toEqual({
			kind: "landing",
			choice: "acceptTakeover",
		});
	});

	it("aggressive declines when the bid would breach its reserve", () => {
		expect(chooseAiAction(takeoverState("aggressive", 480, false), lcg(1))).toEqual({
			kind: "landing",
			choice: "declineTakeover",
		}); // 480 - 440 = 40 < 80
	});

	it("both profiles chase pair completions when the reserve clears", () => {
		// 800 CR leaves 360 after the 440 bid — over both reserves.
		expect(chooseAiAction(takeoverState("conservative", 800, true), lcg(1))).toEqual({
			kind: "landing",
			choice: "acceptTakeover",
		});
		expect(chooseAiAction(takeoverState("aggressive", 800, true), lcg(1))).toEqual({
			kind: "landing",
			choice: "acceptTakeover",
		});
		// Conservative still needs the deep pair reserve: 600 leaves 160 < 240.
		expect(chooseAiAction(takeoverState("conservative", 600, true), lcg(1))).toEqual({
			kind: "landing",
			choice: "declineTakeover",
		});
	});
});

describe("chooseAiAction — liquidation ordering", () => {
	function debtGame(profile: AiProfileId): GameState {
		const game = aiGame(profile);
		patchPlayer(game, 0, { credits: 40 });
		game.phase = "awaitingLiquidation";
		game.debt = 400;
		game.creditorId = 1;
		return game;
	}

	function firstMove(game: GameState): LiquidationMove {
		const action = chooseAiAction(game, lcg(3));
		expect(action.kind).toBe("liquidation");
		if (action.kind !== "liquidation") throw new Error("unreachable");
		return action.move;
	}

	it("conservative mortgages the cheapest solo sector first", () => {
		const game = debtGame("conservative");
		claim(game, 1, 0); // Mercury 60, solo
		claim(game, 22, 0); // Pluto 300, solo
		expect(firstMove(game)).toEqual({ kind: "mortgage", tile: 1 });
	});

	it("aggressive mortgages the priciest sector first", () => {
		const game = debtGame("aggressive");
		claim(game, 1, 0);
		claim(game, 22, 0);
		expect(firstMove(game)).toEqual({ kind: "mortgage", tile: 22 });
	});

	it("conservative sells outposts before the Starbase; aggressive sells the Starbase first", () => {
		const conservative = debtGame("conservative");
		claim(conservative, 15, 0, { outposts: 2, starbase: true });
		expect(firstMove(conservative)).toEqual({ kind: "sell", tile: 15, tier: "outpost" });

		const aggressive = debtGame("aggressive");
		claim(aggressive, 15, 0, { outposts: 2, starbase: true });
		expect(firstMove(aggressive)).toEqual({ kind: "sell", tile: 15, tier: "starbase" });
	});

	it("declares bankruptcy only when nothing can be raised", () => {
		expect(firstMove(debtGame("conservative"))).toEqual({ kind: "bankrupt" });
		expect(firstMove(debtGame("aggressive"))).toEqual({ kind: "bankrupt" });
	});

	it("breaks exact ties with the injected roller, deterministically per seed", () => {
		// Mercury (1) and Venus (2): same rank, same price (60), both solo.
		const build = (profile: AiProfileId) => {
			const game = debtGame(profile);
			claim(game, 1, 0);
			claim(game, 2, 0);
			return game;
		};
		expect(firstMove(build("conservative"))).toEqual({ kind: "mortgage", tile: 1 });
		expect(firstMove(build("conservative"))).toEqual({ kind: "mortgage", tile: 1 });
		expect(chooseAiAction(build("conservative"), () => 0.9)).toEqual({
			kind: "liquidation",
			move: { kind: "mortgage", tile: 2 },
		});
	});
});

describe("chooseAiAction — determinism and purity", () => {
	it("is a pure function of state + seeded roller across every phase", () => {
		const scenarios: Array<() => GameState> = [
			() => aiGame("conservative"),
			() => {
				const game = aiGame("aggressive");
				game.lastRoll = { d1: 5, d2: 1 };
				return game;
			},
			() => {
				const game = aiGame("conservative");
				patchPlayer(game, 0, { credits: 10 });
				game.phase = "awaitingLiquidation";
				game.debt = 300;
				game.creditorId = 1;
				claim(game, 5, 0, { outposts: 1 });
				claim(game, 6, 0, { outposts: 1 });
				return game;
			},
		];
		for (const make of scenarios) {
			const game = make();
			const before = snapshot(game);
			const first = chooseAiAction(game, lcg(42));
			const second = chooseAiAction(game, lcg(42));
			expect(first).toEqual(second);
			expect(snapshot(game)).toBe(before);
		}
	});

	it("throws on gameOver instead of guessing", () => {
		const game = aiGame("conservative");
		game.phase = "gameOver";
		expect(() => chooseAiAction(game, lcg(1))).toThrow(/gameOver/);
	});
});

describe("applyAiAction — one action, one engine transition", () => {
	it("maps roll onto the movement engine without mutating the input", () => {
		const game = aiGame("conservative");
		const before = snapshot(game);
		const outcome = applyAiAction(game, { kind: "roll" }, lcg(11));
		expect(outcome.state.lastRoll).not.toBeNull();
		expect(outcome.state.players[0]?.pos).not.toBe(0);
		expect(snapshot(game)).toBe(before);
	});

	it("applies endTurn, card draw, and black-hole escapes", () => {
		const game = aiGame("conservative");
		game.lastRoll = { d1: 2, d2: 2 };
		expect(applyAiAction(game, { kind: "endTurn" }, lcg(1)).state.currentPlayerIndex).toBe(1);

		const cardGame = aiGame("aggressive");
		cardGame.phase = "awaitingCard";
		patchPlayer(cardGame, 0, { pos: 4 });
		const drawn = applyAiAction(cardGame, { kind: "card" }, lcg(2));
		expect(drawn.state.pendingCard).not.toBeNull();

		const hole = aiGame("conservative");
		hole.phase = "awaitingBlackHoleChoice";
		patchPlayer(hole, 0, { inBlackHole: true });
		hole.lastRoll = { d1: 1, d2: 2 };
		const escaped = applyAiAction(hole, { kind: "blackHole", choice: "fuel" }, lcg(1));
		expect(escaped.state.players[0]?.inBlackHole).toBe(false);
		expect(escaped.events.some((e) => e.type === "escape")).toBe(true);
	});

	it("commits landing and liquidation actions through the engine", () => {
		const buyGame = aiGame("aggressive");
		buyGame.phase = "awaitingLandingAction";
		patchPlayer(buyGame, 0, { pos: 15, credits: 500 });
		const bought = applyAiAction(buyGame, { kind: "landing", choice: "buy" }, lcg(1));
		expect(bought.state.ownership[15]?.ownerId).toBe(0);
		expect(bought.state.phase).toBe("rolling");

		const liqGame = aiGame("conservative");
		liqGame.phase = "awaitingLiquidation";
		liqGame.debt = 500;
		patchPlayer(liqGame, 0, { credits: 10 });
		claim(liqGame, 22, 0);
		const mortgaged = applyAiAction(
			liqGame,
			{ kind: "liquidation", move: { kind: "mortgage", tile: 22 } },
			lcg(1),
		);
		expect(mortgaged.state.ownership[22]?.mortgaged).toBe(true);
		expect(mortgaged.state.players[0]?.credits).toBeGreaterThan(10);
	});

	it("every action the chooser can emit stays applicable over a long walk", () => {
		// Drive a 3-seat AI match with the same settle parity the view layer
		// uses (resolveLanding after roll/escape, commit after draw, endTurn
		// after hold) and assert no action ever throws or stalls.
		const game = aiGame("conservative", 3);
		const rng = lcg(99);
		for (let step = 0; step < 200 && game.phase !== "gameOver"; step += 1) {
			const action = chooseAiAction(game, rng);
			Object.assign(game, applyAiAction(game, action, rng).state);
			if (action.kind === "blackHole" && action.choice === "hold") {
				Object.assign(game, endTurn(game));
			} else if (action.kind === "card") {
				Object.assign(game, commitPendingCard(game).state);
			} else if (action.kind === "roll" || action.kind === "blackHole") {
				if (game.phase === "rolling") Object.assign(game, resolveLanding(game).state);
			}
		}
		expect(game.log.length).toBeGreaterThan(10);
	});
});

describe("createGame seat control defaults (M6)", () => {
	it("defaults every seat to human with a null profile", () => {
		const game = createGame(4);
		for (const player of game.players) {
			expect(player.controller).toBe("human");
			expect(player.aiProfile).toBeNull();
		}
	});

	it("wires AI seats and defaults a missing profile to conservative", () => {
		const game = createGame(3, {
			seats: [
				{ name: "A", controller: "ai", aiProfile: "aggressive" },
				{ name: "B", controller: "ai" },
				{ name: "C" },
			],
		});
		expect(game.players[0]?.controller).toBe("ai");
		expect(game.players[0]?.aiProfile).toBe("aggressive");
		expect(game.players[1]?.aiProfile).toBe("conservative");
		expect(game.players[2]?.controller).toBe("human");
		expect(game.players[2]?.aiProfile).toBeNull();
	});

	it("ignores aiProfile on human seats (cross-field rule)", () => {
		const game = createGame(2, { seats: [{ name: "A", aiProfile: "aggressive" }] });
		expect(game.players[0]?.controller).toBe("human");
		expect(game.players[0]?.aiProfile).toBeNull();
	});
});

describe("profile metadata", () => {
	it("exposes distinct readable labels and blurbs for both profiles", () => {
		expect(Object.keys(AI_PROFILES).sort()).toEqual(["aggressive", "conservative"]);
		expect(AI_PROFILE_META.conservative.label).toBe("CONSERVATIVE");
		expect(AI_PROFILE_META.aggressive.label).toBe("AGGRESSIVE");
		expect(AI_PROFILE_META.conservative.blurb).not.toBe(AI_PROFILE_META.aggressive.blurb);
	});

	it("keeps the active commander reachable through the helpers", () => {
		const game = aiGame("conservative");
		expect(active(game).id).toBe(0);
	});
});
