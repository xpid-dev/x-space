import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STARTING_CREDITS } from "$lib/engine/game";
import type { GameConfig, PlayerConfig } from "$lib/engine/types";
import { DEFAULT_MODIFIERS } from "$lib/engine/types";
import { AI_STEP_FAST_MS, AI_STEP_NORMAL_MS, aiTurn } from "./ai.svelte";
import { auction } from "./auction.svelte";
import { game } from "./game.svelte";
import { seamSetCredits, seamSetOwnership, seamSetPosition } from "./game-seams";
import { graphics } from "./graphics.svelte";

/**
 * View-layer AI turn controller tests (docs/7-milestone-ai-opponents.md §3,
 * RFC review concern #2): the step-loop contract is pinned here — readable
 * pacing, self-rescheduling multi-step turns (build chains, liquidation),
 * instant reduced-motion stepping, speed re-pacing, leak-free teardown, and
 * a full all-AI spectator match running to elimination on fake timers.
 *
 * The controller drives GameStore public actions only; these tests assert
 * through the store's observable state, never through the engine directly.
 */

const AI_CONSERVATIVE: PlayerConfig = {
	name: "Alpha",
	colorIndex: 0,
	iconIndex: 0,
	controller: "ai",
	aiProfile: "conservative",
};
const AI_AGGRESSIVE: PlayerConfig = {
	name: "Bravo",
	colorIndex: 1,
	iconIndex: 1,
	controller: "ai",
	aiProfile: "aggressive",
};
const HUMAN_SEAT: PlayerConfig = {
	name: "Charlie",
	colorIndex: 2,
	iconIndex: 2,
	controller: "human",
	aiProfile: "conservative",
};

function startMatch(
	seats: readonly PlayerConfig[],
	modifiers: Partial<GameConfig["modifiers"]> = {},
): void {
	game.start({ players: seats, modifiers: { ...DEFAULT_MODIFIERS, ...modifiers } });
}

/** Advance the fake clock one step at a time until `done` or the budget hits. */
function advanceUntil(done: () => boolean, budget: number, delay = AI_STEP_NORMAL_MS): number {
	for (let i = 0; i < budget && !done(); i += 1) {
		vi.advanceTimersByTime(delay);
	}
	return budget;
}

beforeEach(() => {
	vi.useFakeTimers();
	graphics.reduceMotion = false;
	aiTurn.stop();
	aiTurn.setSpeed("normal");
});

afterEach(() => {
	aiTurn.stop();
	game.quitToSetup();
	graphics.reduceMotion = false;
	vi.useRealTimers();
});

describe("engagement and pacing", () => {
	it("sync engages the AI seat and paces the first step at Normal speed", () => {
		startMatch([AI_CONSERVATIVE, HUMAN_SEAT]);
		game.queueDice([[1, 1]]); // Earth → Venus (2)
		aiTurn.sync();
		expect(aiTurn.busy).toBe(true);
		expect(aiTurn.activeSeatId).toBe("p1");
		expect(aiTurn.pendingStep).toBe(true);
		expect(aiTurn.acting).toBe(true); // seat-based human-control lock

		vi.advanceTimersByTime(AI_STEP_NORMAL_MS - 1);
		expect(game.hasRolled).toBe(false); // still pacing
		vi.advanceTimersByTime(1);
		expect(game.hasRolled).toBe(true);
		expect(game.active?.pos).toBe(2);
		expect(game.decision?.kind).toBe("buy");
	});

	it("self-reschedules through buy and end-turn, then disengages on the human seat", () => {
		startMatch([AI_CONSERVATIVE, HUMAN_SEAT]);
		game.queueDice([[1, 1]]); // Venus, unowned → conservative buys (1500 ≥ 100+100)
		aiTurn.sync();

		vi.advanceTimersByTime(AI_STEP_NORMAL_MS); // roll
		expect(game.hasRolled).toBe(true);
		vi.advanceTimersByTime(AI_STEP_NORMAL_MS); // buy
		expect(game.state?.ownership[2]?.ownerId).toBe("p1");
		expect(game.decision).toBeNull();
		expect(game.active?.credits).toBe(1400);
		vi.advanceTimersByTime(AI_STEP_NORMAL_MS); // end-turn
		expect(game.state?.currentPlayerIndex).toBe(1);
		expect(aiTurn.busy).toBe(false);
		expect(aiTurn.pendingStep).toBe(false);
		expect(aiTurn.acting).toBe(false);
		// A human seat is never driven, even if sync runs again.
		aiTurn.sync();
		expect(aiTurn.busy).toBe(false);
		vi.advanceTimersByTime(10_000);
		expect(game.state?.turnCount).toBe(1);
	});

	it("a fast toggle re-paces a pending step immediately", () => {
		startMatch([AI_CONSERVATIVE, HUMAN_SEAT]);
		game.queueDice([[1, 1]]);
		aiTurn.sync();
		aiTurn.setSpeed("fast");
		expect(aiTurn.speed).toBe("fast");
		expect(aiTurn.stepDelayMs).toBe(AI_STEP_FAST_MS);
		// The pending 900ms step was cancelled and re-armed at 350ms.
		vi.advanceTimersByTime(AI_STEP_FAST_MS - 1);
		expect(game.hasRolled).toBe(false);
		vi.advanceTimersByTime(1);
		expect(game.hasRolled).toBe(true);
	});

	it("reduced motion steps instantly (0 ms)", () => {
		graphics.reduceMotion = true;
		startMatch([AI_CONSERVATIVE, HUMAN_SEAT]);
		game.queueDice([[1, 1]]);
		aiTurn.sync();
		expect(aiTurn.stepDelayMs).toBe(0);
		vi.advanceTimersByTime(1);
		expect(game.hasRolled).toBe(true);
	});

	it("stop tears the loop down: no pending handle, no further steps", () => {
		startMatch([AI_CONSERVATIVE, HUMAN_SEAT]);
		game.queueDice([[1, 1]]);
		aiTurn.sync();
		vi.advanceTimersByTime(100);
		aiTurn.stop();
		expect(aiTurn.busy).toBe(false);
		expect(aiTurn.activeSeatId).toBeNull();
		expect(aiTurn.pendingStep).toBe(false);
		vi.advanceTimersByTime(20_000);
		expect(game.hasRolled).toBe(false); // leak-free: nothing fired after stop
	});

	it("never engages on a human seat", () => {
		startMatch([HUMAN_SEAT, AI_CONSERVATIVE]);
		aiTurn.sync();
		expect(aiTurn.busy).toBe(false);
		expect(aiTurn.pendingStep).toBe(false);
		expect(aiTurn.acting).toBe(false);
		vi.advanceTimersByTime(10_000);
		expect(game.hasRolled).toBe(false);
	});
});

describe("multi-step turns (step-loop contract)", () => {
	it("build chain: one open prompt drives repeated build steps", () => {
		startMatch([AI_CONSERVATIVE, HUMAN_SEAT]);
		seamSetCredits("p1", 5000);
		seamSetOwnership("p1", [{ index: 8 }, { index: 9 }]); // Ceres + Vesta pair
		seamSetPosition("p1", 1);
		game.queueDice([[3, 4]]); // Mercury → Ceres (8): own planet → upgrade prompt
		aiTurn.sync();

		vi.advanceTimersByTime(AI_STEP_NORMAL_MS); // roll
		vi.advanceTimersByTime(AI_STEP_NORMAL_MS); // first outpost
		expect(game.state?.ownership[8]?.outposts).toBe(1);
		// The prompt stays open for further builds (store contract).
		expect(game.decision?.kind).toBe("upgrade");

		// Two more outposts, then the starbase, then skip-upgrade, then end-turn.
		advanceUntil(() => game.state?.currentPlayerIndex === 1, 8);
		expect(game.state?.ownership[8]).toMatchObject({ outposts: 3, starbase: true });
		expect(game.state?.currentPlayerIndex).toBe(1);
		expect(aiTurn.busy).toBe(false);
		expect(aiTurn.pendingStep).toBe(false);
	});

	it("liquidation: multi-sell then mortgage settles debt in BOARD order", () => {
		startMatch([AI_CONSERVATIVE, HUMAN_SEAT]);
		seamSetCredits("p1", 10);
		seamSetOwnership("p1", [
			{ index: 5, outposts: 2 },
			{ index: 8, outposts: 1 },
		]);
		seamSetOwnership("p2", [{ index: 12, outposts: 3 }]); // Jupiter starbase rent 192
		seamSetPosition("p1", 10);
		game.queueDice([[1, 1]]); // Whirlpool → Jupiter (12): 192 rent vs 10 credits
		aiTurn.sync();

		vi.advanceTimersByTime(AI_STEP_NORMAL_MS); // roll → debt created
		expect(game.pendingDebt?.amount).toBe(192);

		// sell Mars ×2 (+50 each), sell Ceres (+50), mortgage Mars (+70) → 230 ≥ 192 settles.
		advanceUntil(() => game.pendingDebt === null, 8);
		expect(game.pendingDebt).toBeNull();
		expect(game.state?.ownership[5]).toMatchObject({ outposts: 0, mortgaged: true });
		expect(game.state?.ownership[8]).toMatchObject({ outposts: 0, mortgaged: false });
		expect(game.active?.credits).toBe(38); // 10 + 150 + 70 − 192
		expect(game.state?.players[1].credits).toBe(1692); // 1500 + 192
		// The turn still completes: end-turn hands over to the human seat.
		advanceUntil(() => game.state?.currentPlayerIndex === 1, 4);
		expect(game.state?.currentPlayerIndex).toBe(1);
		expect(aiTurn.busy).toBe(false);
	});

	it("aggressive AI accepts a Hostile Takeover above its 50 slack", () => {
		startMatch([AI_AGGRESSIVE, HUMAN_SEAT], { hostileTakeover: true });
		seamSetCredits("p1", 500);
		seamSetOwnership("p2", [{ index: 5 }]); // Mars, un-upgraded → takeover price 120
		seamSetPosition("p1", 3);
		game.queueDice([[1, 1]]); // Andromeda → Mars (5)
		aiTurn.sync();

		advanceUntil(() => game.state?.ownership[5]?.ownerId === "p1", 6);
		expect(game.state?.ownership[5]?.ownerId).toBe("p1");
		advanceUntil(() => game.state?.currentPlayerIndex === 1, 4);
		expect(game.state?.currentPlayerIndex).toBe(1);
		expect(aiTurn.busy).toBe(false);
	});
});

describe("M7: Orbital Auction engagement", () => {
	/** p1 (human) passes on Venus → the auction cursor lands on p2 (AI). */
	function openVenusAuction(): void {
		startMatch([HUMAN_SEAT, AI_CONSERVATIVE]);
		game.queueDice([[1, 1]]); // Earth → Venus (2), unclaimed
		game.roll();
		expect(game.decision?.kind).toBe("buy");
		game.pass();
		expect(game.auction).toMatchObject({ spaceIndex: 2, order: ["p2", "p1"], cursor: 0 });
	}

	it("drives the AI cursor bid, then hands the rotation back to the human", () => {
		openVenusAuction();
		aiTurn.sync();
		expect(aiTurn.busy).toBe(true);
		expect(aiTurn.activeSeatId).toBe("p2");
		expect(aiTurn.acting).toBe(true); // human controls lock while the AI bids

		// Conservative AI on Venus (60): willingness 60−50 = 10 = the floor.
		vi.advanceTimersByTime(AI_STEP_NORMAL_MS);
		expect(game.state?.auction?.currentBid).toBe(10);
		expect(game.state?.auction?.highBidderId).toBe("p2");
		// The cursor rotates to the human passer: the driver stands down.
		expect(game.state?.auction?.cursor).toBe(1);
		expect(aiTurn.busy).toBe(false);
		expect(aiTurn.pendingStep).toBe(false);
		expect(aiTurn.acting).toBe(false);

		// The human drops out → the lone high bidder wins at 10.
		auction.drop();
		expect(game.state?.auction).toBeNull();
		expect(game.state?.ownership[2]).toMatchObject({ ownerId: "p2" });
		expect(game.state?.players.find((p) => p.id === "p2")?.credits).toBe(STARTING_CREDITS - 10);
	});

	it("an auction that fails at open never engages the driver", () => {
		startMatch([HUMAN_SEAT, AI_CONSERVATIVE]);
		seamSetCredits("p2", 5); // below Venus's 10 cr opening bid
		game.queueDice([[1, 1]]);
		game.roll();
		game.pass();
		// p2 auto-drops at open; the passer never bid → the auction fails.
		expect(game.state?.auction).toBeNull();
		expect(game.state?.ownership[2]).toBeUndefined();
		aiTurn.sync();
		expect(aiTurn.busy).toBe(false);
		expect(aiTurn.pendingStep).toBe(false);
	});

	it("stop() during an AI auction step cancels the pending step (leak-free)", () => {
		openVenusAuction();
		aiTurn.sync();
		expect(aiTurn.pendingStep).toBe(true);
		aiTurn.stop();
		expect(aiTurn.pendingStep).toBe(false);
		expect(aiTurn.busy).toBe(false);
		vi.advanceTimersByTime(AI_STEP_NORMAL_MS * 3);
		expect(game.state?.auction?.currentBid).toBe(0); // no step ran
	});
});

describe("all-AI spectator match", () => {
	it("four AI seats run to elimination with no leaks", () => {
		startMatch([AI_CONSERVATIVE, AI_AGGRESSIVE, AI_CONSERVATIVE, AI_AGGRESSIVE]);
		aiTurn.sync();
		expect(aiTurn.busy).toBe(true);
		// Every step is one fake-clock advance; a standard match converges well
		// inside the budget (balance sims: median 61 turns for 2p).
		advanceUntil(() => game.gameOver, 3000);
		expect(game.gameOver).toBe(true);
		expect(game.state?.winnerId).not.toBeNull();
		expect(game.state?.endReason).toBe("elimination");
		expect(game.state?.players.filter((p) => !p.bankrupt)).toHaveLength(1);
		// The driver disengages cleanly once the match is over.
		expect(aiTurn.busy).toBe(false);
		expect(aiTurn.pendingStep).toBe(false);
		expect(aiTurn.activeSeatId).toBeNull();
	}, 15_000);
});
