/**
 * AI turn controller suite (M6): pacing order, single-timer discipline,
 * leak-free teardown, speed re-arming, reduced-motion instant stepping, and
 * the dispatch table — all against a FAKE scheduler (zero real timers, zero
 * sleeps) and a fake store-action surface.
 */
import { describe, expect, it } from "vitest";
import { replacePlayer } from "$lib/engine/economy";
import { createGame } from "$lib/engine/game";
import type { GameState } from "$lib/engine/types";
import {
	AI_BEAT_MS,
	type AiControllerDeps,
	type AiTurnActions,
	type AiTurnSnapshot,
	createAiTurnController,
} from "./ai-controller.svelte";
import type { AiSpeed } from "./persistence";

/** Fake scheduler: records pending beats; `tick` fires them all. */
function fakeClock() {
	const pending = new Map<number, { fn: () => void; delay: number }>();
	let nextHandle = 1;
	return {
		schedule: (fn: () => void, delayMs: number): number => {
			const handle = nextHandle;
			nextHandle += 1;
			pending.set(handle, { fn, delay: delayMs });
			return handle;
		},
		cancel: (handle: number): void => {
			pending.delete(handle);
		},
		/** Fires every pending beat in insertion order (like real timeouts). */
		tick(): void {
			const due = [...pending.entries()].sort((a, b) => a[0] - b[0]);
			pending.clear();
			for (const [, beat] of due) beat.fn();
		},
		count: (): number => pending.size,
		delays: (): readonly number[] => [...pending.values()].map((beat) => beat.delay),
	};
}

/** Records every store action the controller dispatches. */
function fakeActions(): AiTurnActions & { calls: string[] } {
	const calls: string[] = [];
	return {
		calls,
		roll: () => calls.push("roll"),
		dismissCard: () => calls.push("dismissCard"),
		buy: () => calls.push("buy"),
		pass: () => calls.push("pass"),
		build: (tier) => calls.push(`build:${tier}`),
		declineUpgrade: () => calls.push("declineUpgrade"),
		acceptTakeover: () => calls.push("acceptTakeover"),
		declineTakeover: () => calls.push("declineTakeover"),
		payFuel: () => calls.push("payFuel"),
		endTurn: () => calls.push("endTurn"),
		sellUpgradeAt: (index) => calls.push(`sell:${index}`),
		mortgageAt: (index) => calls.push(`mortgage:${index}`),
		declareBankruptcy: () => calls.push("bankrupt"),
		auctionBid: (amount) => calls.push(`auctionBid:${amount}`),
		auctionDrop: () => calls.push("auctionDrop"),
		proposeTrade: (offer) => calls.push(`proposeTrade:${offer.fromId}->${offer.toId}`),
		respondTrade: (accept) => calls.push(`respondTrade:${accept}`),
	};
}

function aiGame(profile: "conservative" | "aggressive" = "conservative"): GameState {
	const base = createGame(2);
	return replacePlayer(base, 0, { ...base.players[0], controller: "ai", aiProfile: profile });
}

function snapshot(overrides: Partial<AiTurnSnapshot> = {}): AiTurnSnapshot {
	return {
		game: aiGame(),
		phase: "awaitingRoll",
		screen: "board",
		pendingDecision: null,
		pendingCard: null,
		pendingTrade: null,
		proposedTo: [],
		...overrides,
	};
}

function controller(
	clock = fakeClock(),
	overrides: Partial<AiControllerDeps> = {},
): {
	controller: ReturnType<typeof createAiTurnController>;
	clock: ReturnType<typeof fakeClock>;
	speeds: AiSpeed[];
} {
	const speeds: AiSpeed[] = [];
	const deps: AiControllerDeps = {
		schedule: clock.schedule,
		cancel: clock.cancel,
		loadSpeed: () => "normal",
		persistSpeed: (speed) => speeds.push(speed),
		isReducedMotion: () => false,
		...overrides,
	};
	return { controller: createAiTurnController(deps), clock, speeds };
}

describe("AI turn scheduling", () => {
	it("schedules exactly one Normal-speed beat for an AI seat and rolls on tick", () => {
		const { controller: ctl, clock } = controller();
		const actions = fakeActions();
		ctl.sync(snapshot(), actions);
		expect(ctl.aiActive).toBe(true);
		expect(clock.count()).toBe(1);
		expect(clock.delays()).toEqual([AI_BEAT_MS.normal]);
		clock.tick();
		expect(actions.calls).toEqual(["roll"]);
	});

	it("never schedules for a human seat, the setup screen, or a finished match", () => {
		const { controller: ctl, clock } = controller();
		const actions = fakeActions();
		const human = createGame(2);
		ctl.sync({ ...snapshot(), game: human }, actions);
		ctl.sync({ ...snapshot(), screen: "setup" }, actions);
		ctl.sync({ ...snapshot(), game: { ...aiGame(), winner: 1 } }, actions);
		expect(clock.count()).toBe(0);
		expect(ctl.aiActive).toBe(false);
		expect(actions.calls).toEqual([]);
	});

	it("keeps the UI locked (aiActive) even when the engine has nothing to do", () => {
		const { controller: ctl, clock } = controller();
		ctl.sync(snapshot({ phase: "resolving" }), fakeActions());
		expect(ctl.aiActive).toBe(true);
		expect(clock.count()).toBe(0); // no beat — but the lock holds
	});

	it("dispatches the card presentation before any landing decision", () => {
		const { controller: ctl, clock } = controller();
		const actions = fakeActions();
		ctl.sync(
			snapshot({
				phase: "resolving",
				pendingCard: { deck: "cosmicAnomaly", cardId: "eclipse", playerId: 0 },
			}),
			actions,
		);
		clock.tick();
		expect(actions.calls).toEqual(["dismissCard"]);
	});

	it("routes a Buy decision through the store's buy action", () => {
		const { controller: ctl, clock } = controller();
		const actions = fakeActions();
		ctl.sync(
			snapshot({ phase: "resolving", pendingDecision: { kind: "buy", index: 1, price: 60 } }),
			actions,
		);
		clock.tick();
		expect(actions.calls).toEqual(["buy"]);
	});

	it("drives AI liquidation through the sell action (cheapest tier first)", () => {
		const { controller: ctl, clock } = controller();
		const actions = fakeActions();
		const state = {
			...aiGame(),
			owners: { 1: 0, 2: 0 },
			upgrades: { 1: 2, 2: 1 },
			liquidation: { owed: 90, creditorId: 1, source: "rent" as const },
		};
		ctl.sync(snapshot({ game: state, phase: "resolving" }), actions);
		clock.tick();
		expect(actions.calls).toEqual(["sell:1"]);
	});
});

describe("teardown & re-arming (leak-free guarantees)", () => {
	it("stop() cancels the pending beat and releases the lock", () => {
		const { controller: ctl, clock } = controller();
		const actions = fakeActions();
		ctl.sync(snapshot(), actions);
		ctl.stop();
		expect(clock.count()).toBe(0);
		expect(ctl.aiActive).toBe(false);
		clock.tick(); // a cancelled beat must never fire
		expect(actions.calls).toEqual([]);
	});

	it("stop() is idempotent and safe before any sync", () => {
		const { controller: ctl } = controller();
		expect(() => {
			ctl.stop();
			ctl.stop();
		}).not.toThrow();
	});

	it("a New Game mid-AI-turn re-arms with exactly ONE fresh beat", () => {
		const { controller: ctl, clock } = controller();
		const actions = fakeActions();
		ctl.sync(snapshot(), actions);
		expect(clock.count()).toBe(1);
		ctl.stop(); // startMatch/resetToSetup funnel here
		ctl.sync(snapshot(), actions);
		expect(clock.count()).toBe(1); // never two overlapping beats
		clock.tick();
		expect(actions.calls).toEqual(["roll"]);
	});

	it("re-arms (never stacks) when the pending action changes", () => {
		const { controller: ctl, clock } = controller();
		const actions = fakeActions();
		ctl.sync(snapshot(), actions); // roll queued
		ctl.sync(snapshot({ phase: "awaitingEndTurn" }), actions); // endTurn queued
		expect(clock.count()).toBe(1);
		clock.tick();
		expect(actions.calls).toEqual(["endTurn"]); // the stale roll never fired
	});

	it("keeps the existing timer when the same action is re-synced (no starvation)", () => {
		const { controller: ctl, clock } = controller();
		ctl.sync(snapshot(), fakeActions());
		const firstDelays = clock.delays();
		ctl.sync(snapshot(), fakeActions());
		ctl.sync(snapshot(), fakeActions());
		expect(clock.count()).toBe(1);
		expect(clock.delays()).toEqual(firstDelays);
	});

	it("stepOnce fires the pending beat immediately (test seam)", () => {
		const { controller: ctl, clock } = controller();
		const actions = fakeActions();
		ctl.sync(snapshot(), actions);
		ctl.stepOnce();
		expect(actions.calls).toEqual(["roll"]);
		expect(clock.count()).toBe(0);
		ctl.stepOnce(); // nothing pending — safe no-op
		expect(actions.calls).toEqual(["roll"]);
	});
});

describe("AI Speed preference", () => {
	it("defaults to the persisted speed and exposes the getter", () => {
		const { controller: ctl } = controller(fakeClock(), { loadSpeed: () => "fast" });
		expect(ctl.speed).toBe("fast");
	});

	it("setSpeed persists and re-arms the in-flight beat at the new spacing", () => {
		const { controller: ctl, clock, speeds } = controller();
		ctl.sync(snapshot(), fakeActions());
		expect(clock.delays()).toEqual([AI_BEAT_MS.normal]);
		ctl.setSpeed("fast");
		expect(speeds).toEqual(["fast"]);
		expect(clock.count()).toBe(1); // re-armed, not stacked
		expect(clock.delays()).toEqual([AI_BEAT_MS.fast]);
	});

	it("fast beats are strictly snappier than normal ones", () => {
		expect(AI_BEAT_MS.fast).toBeLessThan(AI_BEAT_MS.normal);
	});

	it("reduced motion steps instantly (0ms) but still routes through the actions", () => {
		const { controller: ctl, clock } = controller(fakeClock(), { isReducedMotion: () => true });
		const actions = fakeActions();
		ctl.sync(snapshot(), actions);
		expect(clock.delays()).toEqual([0]);
		clock.tick();
		expect(actions.calls).toEqual(["roll"]);
	});
});

describe("dispatch table coverage", () => {
	it("buy and endTurn dispatch through their store actions", () => {
		const dispatches: [Partial<AiTurnSnapshot>, string][] = [
			[{ phase: "resolving", pendingDecision: { kind: "buy", index: 1, price: 60 } }, "buy"],
			[{ phase: "awaitingEndTurn" }, "endTurn"],
		];
		for (const [overrides, expected] of dispatches) {
			const { controller: ctl, clock } = controller();
			const actions = fakeActions();
			ctl.sync(snapshot(overrides), actions);
			clock.tick();
			expect(actions.calls).toEqual([expected]);
		}
	});

	it("mortgage and bankrupt drive the liquidation paths", () => {
		// Mortgage path: debt with no upgrades standing.
		const mortgaged = {
			...aiGame(),
			owners: { 1: 0 },
			liquidation: { owed: 30, creditorId: null, source: "fuel" as const },
		};
		const m = controller();
		const mActions = fakeActions();
		m.controller.sync(snapshot({ game: mortgaged, phase: "resolving" }), mActions);
		m.clock.tick();
		expect(mActions.calls).toEqual(["mortgage:1"]);

		// Bankruptcy path: debt with nothing left to raise.
		const broke = {
			...aiGame(),
			owners: { 1: 0 },
			mortgaged: { 1: true },
			liquidation: { owed: 30, creditorId: 1, source: "rent" as const },
		};
		const b = controller();
		const bActions = fakeActions();
		b.controller.sync(snapshot({ game: broke, phase: "resolving" }), bActions);
		b.clock.tick();
		expect(bActions.calls).toEqual(["bankrupt"]);
	});

	it("the trapped-fuel dispatch fires payFuel for an aggressive pilot", () => {
		const trapped = replacePlayer(aiGame("aggressive"), 0, {
			...aiGame("aggressive").players[0],
			inBlackHole: true,
			position: 14,
			credits: 900,
		});
		const { controller: ctl, clock } = controller();
		const actions = fakeActions();
		ctl.sync(snapshot({ game: trapped }), actions);
		clock.tick();
		expect(actions.calls).toEqual(["payFuel"]);
	});

	it("upgrade decisions build or decline per the profile buffer", () => {
		const upgrade = { kind: "upgrade", index: 1, level: 0, canStarbase: false } as const;
		const rich = replacePlayer(aiGame("aggressive"), 0, {
			...aiGame("aggressive").players[0],
			credits: 1000,
		});
		const { controller: ctl, clock } = controller();
		const actions = fakeActions();
		ctl.sync(snapshot({ game: rich, phase: "resolving", pendingDecision: upgrade }), actions);
		clock.tick();
		expect(actions.calls).toEqual(["build:outpost"]);

		const tight = replacePlayer(aiGame("conservative"), 0, {
			...aiGame("conservative").players[0],
			credits: 400,
		});
		const second = controller();
		const secondActions = fakeActions();
		second.controller.sync(
			snapshot({ game: tight, phase: "resolving", pendingDecision: upgrade }),
			secondActions,
		);
		second.clock.tick();
		expect(secondActions.calls).toEqual(["declineUpgrade"]);
	});
});
