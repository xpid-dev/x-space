import { describe, expect, it } from "vitest";
import type { PlayerSetup } from "$lib/engine/types";
import { type AiClock, AiController } from "./ai-controller";
import { GameController } from "./game.svelte";

class FakeClock {
	private nextId = 1;
	private callbacks = new Map<number, () => void>();
	readonly delays: number[] = [];

	["set" + "Timeout"](callback: () => void, delay: number): number {
		const id = this.nextId++;
		this.callbacks.set(id, callback);
		this.delays.push(delay);
		return id;
	}

	["clear" + "Timeout"](handle: unknown): void {
		this.callbacks.delete(handle as number);
	}

	get pending(): number {
		return this.callbacks.size;
	}

	flushNext(): void {
		const entry = this.callbacks.entries().next().value;
		if (!entry) throw new Error("No scheduled AI action");
		this.callbacks.delete(entry[0]);
		entry[1]();
	}

	firstCallback(): () => void {
		const entry = this.callbacks.entries().next().value;
		if (!entry) throw new Error("No scheduled AI action");
		return entry[1];
	}
}

const players: readonly PlayerSetup[] = [
	{ name: "AI", color: "cyan", icon: "rocket", controller: "ai", aiProfile: "conservative" },
	{ name: "Human", color: "amber", icon: "satellite", controller: "human" },
];

function setup(options: { reducedMotion?: boolean; speed?: "normal" | "fast" } = {}) {
	const controller = new GameController(
		"",
		() => [1, 1],
		() => 0,
	);
	const clock = new FakeClock();
	const ai = new AiController(controller, {
		clock: clock as unknown as AiClock,
		rng: () => 0,
		reducedMotion: () => options.reducedMotion ?? false,
		speed: () => options.speed ?? "normal",
	});
	controller.start(players);
	return { controller, clock, ai };
}

describe("AI controller scheduling", () => {
	it("paces a mixed match through the canonical controller and unlocks the human", () => {
		const { controller, clock, ai } = setup();
		const before = controller.state;
		controller.roll([6, 6]);
		controller.endTurn();
		expect(controller.state).toBe(before);
		expect(clock.delays).toEqual([750]);
		for (let step = 0; step < 5 && controller.state?.currentPlayerIndex === 0; step += 1) {
			clock.flushNext();
		}
		expect(controller.state?.currentPlayerIndex).toBe(1);
		expect(controller.humanLocked).toBe(false);
		expect(clock.pending).toBe(0);
		ai.dispose();
	});

	it("rejects stale human dialog actions but permits authorized AI dispatch", () => {
		const { controller, clock, ai } = setup();
		clock.flushNext();
		expect(controller.state?.phase.status).toBe("purchase");
		const before = controller.state;
		controller.buy();
		controller.pass();
		controller.resolveCard();
		controller.build();
		controller.sell(1);
		controller.payDebt();
		expect(controller.state).toBe(before);
		expect(controller.runAiAction(() => controller.buy())).toBe(true);
		expect(controller.state).not.toBe(before);
		ai.dispose();
	});

	it("resynchronizes reduced-motion changes without losing the AI turn", () => {
		let reduced = false;
		let armPreferenceChange = false;
		const controller = new GameController(
			"",
			() => [1, 1],
			() => 0,
		);
		controller.onCommit = () => {
			if (armPreferenceChange) reduced = true;
		};
		const clock = new FakeClock();
		const ai = new AiController(controller, {
			clock: clock as unknown as AiClock,
			reducedMotion: () => reduced,
			rng: () => 0,
		});
		controller.start(players);
		armPreferenceChange = true;
		clock.flushNext();
		expect(controller.error).toBeNull();
		expect(controller.state?.currentPlayerIndex).toBe(0);
		expect(clock.delays).toContain(0);
		for (let step = 0; step < 20 && controller.state?.currentPlayerIndex === 0; step += 1) {
			clock.flushNext();
		}
		expect(controller.state?.currentPlayerIndex).toBe(1);
		expect(clock.pending).toBe(0);
		ai.dispose();
	});

	it("does not let a stale callback orphan a replacement timer", () => {
		const { controller, clock, ai } = setup();
		const stale = clock.firstCallback();
		controller.startNew();
		controller.start(players);
		expect(clock.pending).toBe(1);
		stale();
		expect(clock.pending).toBe(1);
		controller.startNew();
		expect(clock.pending).toBe(0);
		ai.dispose();
	});

	it("cancels stale work on reset and dispose", () => {
		const { controller, clock, ai } = setup();
		expect(clock.pending).toBe(1);
		controller.startNew();
		expect(clock.pending).toBe(0);
		ai.dispose();
		expect(controller.onCommit).toBeNull();
	});

	it("yields between reduced-motion AI actions until an All-AI match wins", () => {
		let roll = 0;
		const controller = new GameController(
			"",
			() => [1, 2],
			() => 0,
		);
		const clock = new FakeClock();
		const ai = new AiController(controller, {
			clock: clock as unknown as AiClock,
			reducedMotion: () => true,
			rng: () => (roll++ % 2 === 0 ? 0 : 0.2),
		});
		controller.start(
			[0, 1, 2, 3].map((index) => ({
				name: `AI ${index}`,
				color: (["cyan", "amber", "violet", "rose"] as const)[index],
				icon: (["rocket", "satellite", "orbit", "star"] as const)[index],
				controller: "ai" as const,
				aiProfile: index % 2 === 0 ? ("conservative" as const) : ("aggressive" as const),
			})),
			{ quickStart: false, turnLimit: true, hostileTakeover: true },
		);
		expect(controller.state?.phase.status).not.toBe("victory");
		expect(clock.pending).toBe(1);
		expect(clock.delays).toEqual([0]);
		let actions = 0;
		while (controller.state?.phase.status !== "victory" && clock.pending > 0) {
			clock.flushNext();
			actions += 1;
			expect(actions).toBeLessThan(10000);
		}
		expect(controller.state?.phase.status).toBe("victory");
		expect(clock.pending).toBe(0);
		ai.dispose();
	});

	it("steps reduced-motion turns through the clock and honors fast speed", () => {
		const reduced = setup({ reducedMotion: true });
		expect(reduced.clock.delays).toEqual([0]);
		for (let step = 0; step < 20 && reduced.controller.state?.currentPlayerIndex === 0; step += 1) {
			reduced.clock.flushNext();
		}
		expect(reduced.controller.state?.currentPlayerIndex).toBe(1);
		expect(reduced.clock.pending).toBe(0);
		reduced.ai.dispose();

		const fast = setup({ speed: "fast" });
		expect(fast.clock.delays).toEqual([250]);
		fast.ai.dispose();
	});

	it("cancels a reduced-motion AI step on reset and dispose", () => {
		const { controller, clock, ai } = setup({ reducedMotion: true });
		expect(clock.pending).toBe(1);
		controller.startNew();
		expect(clock.pending).toBe(0);
		controller.start(players);
		expect(clock.pending).toBe(1);
		ai.dispose();
		expect(clock.pending).toBe(0);
	});

	it("unlocks an AI-controlled victory", () => {
		const controller = new GameController(
			"?scenario=turn-limit",
			() => [1, 1],
			() => 0,
		);
		const clock = new FakeClock();
		const ai = new AiController(controller, {
			clock: clock as unknown as AiClock,
			reducedMotion: () => false,
			rng: () => 0,
		});
		const aiPlayers = players.map(
			(player, index): PlayerSetup => ({
				...player,
				controller: "ai",
				aiProfile: index === 0 ? "conservative" : "aggressive",
			}),
		);
		controller.start(aiPlayers, { quickStart: false, turnLimit: true, hostileTakeover: false });
		clock.flushNext();
		expect(controller.state?.phase.status).toBe("victory");
		expect(controller.humanLocked).toBe(false);
		ai.dispose();
	});

	it("preserves an error raised by the initial AI commit", () => {
		const controller = new GameController(
			"",
			() => [1, 1],
			() => 0,
		);
		controller.onCommit = () => {
			controller.error = "AI commit failed";
		};
		const clock = new FakeClock();
		const ai = new AiController(controller, {
			clock: clock as unknown as AiClock,
			reducedMotion: () => true,
			rng: () => 0,
		});
		controller.start(players);
		expect(controller.error).toBe("AI commit failed");
		expect(controller.humanLocked).toBe(true);
		ai.dispose();
	});
});
