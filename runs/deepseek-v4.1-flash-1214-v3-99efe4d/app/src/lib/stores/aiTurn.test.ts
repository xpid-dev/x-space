import { describe, expect, it } from "vitest";
import { createGame } from "$lib/engine/game";
import { createSeededRng } from "$lib/engine/rng";
import type { GameState } from "$lib/engine/types";
import {
	AI_SPEED_KEY,
	AI_STEP_DELAY_MS,
	aiTurnDelayMs,
	effectiveAiSpeed,
	loadAiSpeed,
	normalizeAiSpeed,
	saveAiSpeed,
} from "./aiPrefs";
import { AiPrefsStore, AiTurnController, type AiTurnView } from "./aiTurn.svelte";
import type { StorageLike } from "./persistence";

function memoryStorage(initial?: string) {
	const data = new Map<string, string>();
	if (initial !== undefined) data.set(AI_SPEED_KEY, initial);
	const storage: StorageLike & { data: Map<string, string> } = {
		data,
		getItem: (key) => data.get(key) ?? null,
		setItem: (key, value) => {
			data.set(key, value);
		},
		removeItem: (key) => {
			data.delete(key);
		},
	};
	return storage;
}

function aiState(phase: GameState["phase"] = "awaiting-roll"): GameState {
	return {
		...createGame(2, {
			players: [
				{
					name: "Pilot 1",
					color: "sky",
					icon: "rocket",
					controller: "ai",
					aiProfile: "conservative",
				},
				{
					name: "Pilot 2",
					color: "rose",
					icon: "star",
					controller: "ai",
					aiProfile: "aggressive",
				},
			],
			rng: createSeededRng(5),
		}),
		phase,
	};
}

interface Scheduled {
	callback: () => void;
	delay: number;
	cancelled: boolean;
}

describe("AI speed preferences", () => {
	it("normalizes, persists, and reports effective pacing", () => {
		expect(normalizeAiSpeed("fast")).toBe("fast");
		expect(normalizeAiSpeed("warp")).toBe("normal");
		expect(loadAiSpeed(null)).toBe("normal");
		expect(loadAiSpeed(memoryStorage())).toBe("normal");
		expect(loadAiSpeed(memoryStorage("fast"))).toBe("fast");
		expect(saveAiSpeed("fast", null)).toBe(false);

		const storage = memoryStorage();
		expect(saveAiSpeed("fast", storage)).toBe(true);
		expect(storage.data.get(AI_SPEED_KEY)).toBe("fast");

		const throwing: StorageLike = {
			getItem: () => {
				throw new Error("blocked");
			},
			setItem: () => {
				throw new Error("quota");
			},
			removeItem: () => {},
		};
		expect(loadAiSpeed(throwing)).toBe("normal");
		expect(saveAiSpeed("fast", throwing)).toBe(false);

		expect(effectiveAiSpeed("normal", false)).toBe("normal");
		expect(effectiveAiSpeed("fast", false)).toBe("fast");
		expect(effectiveAiSpeed("fast", true)).toBe("instant");
		expect(aiTurnDelayMs("normal", false)).toBe(AI_STEP_DELAY_MS.normal);
		expect(aiTurnDelayMs("fast", false)).toBe(AI_STEP_DELAY_MS.fast);
		expect(aiTurnDelayMs("normal", true)).toBe(0);
	});

	it("preference store tracks storage and toggles", () => {
		const storage = memoryStorage();
		const store = new AiPrefsStore({ storage });
		expect(store.speed).toBe("normal");
		store.toggle();
		expect(store.speed).toBe("fast");
		expect(storage.data.get(AI_SPEED_KEY)).toBe("fast");
		store.setSpeed("normal");
		expect(store.speed).toBe("normal");
		expect(storage.data.get(AI_SPEED_KEY)).toBe("normal");
		expect(new AiPrefsStore({ storage: memoryStorage("fast") }).speed).toBe("fast");
	});
});

describe("AI turn controller lifecycle", () => {
	function setup(initial?: Partial<AiTurnView>) {
		const timers: Scheduled[] = [];
		let executed = 0;
		const view: AiTurnView = {
			screen: "board",
			state: aiState(),
			sessionKey: 1,
			speed: "normal",
			reducedMotion: false,
			...initial,
		};
		const controller = new AiTurnController({
			getView: () => view,
			execute: () => {
				executed += 1;
				if (!view.state) return;
				view.state =
					view.state.phase === "awaiting-roll"
						? { ...view.state, phase: "awaiting-end-turn" }
						: { ...(view.state as GameState), phase: "awaiting-end-turn" };
				if (view.state.phase === "awaiting-end-turn") {
					// Keep the fake flow moving to a human turn on the second action.
					if (executed >= 2 && view.state) {
						view.state = {
							...view.state,
							currentPlayerIndex: 1,
							phase: "awaiting-roll",
							players: view.state.players.map((player, index) =>
								index === 1 ? { ...player, controller: "human", aiProfile: null } : player,
							),
						};
					}
				}
			},
			schedule: (callback, delay) => {
				const timer: Scheduled = { callback, delay, cancelled: false };
				timers.push(timer);
				return timer;
			},
			cancel: (handle) => {
				(handle as Scheduled).cancelled = true;
			},
			rng: createSeededRng(12),
		});
		return { controller, timers, view, executedCount: () => executed };
	}

	it("schedules active AI turns and stops after cleanup", () => {
		const { controller, timers, view } = setup();
		controller.sync();
		expect(controller.busy).toBe(true);
		expect(controller.pending).toBe(true);
		expect(controller.pendingPhase).toBe("awaiting-roll");
		expect(timers).toHaveLength(1);
		expect(timers[0]?.delay).toBe(AI_STEP_DELAY_MS.normal);

		// Re-syncing cancels the prior timer instead of stacking one per call.
		controller.sync();
		expect(timers).toHaveLength(2);
		expect(timers[0]?.cancelled).toBe(true);
		expect(timers[1]?.cancelled).toBe(false);

		controller.cancel();
		expect(timers[1]?.cancelled).toBe(true);
		expect(controller.busy).toBe(false);
		expect(controller.pending).toBe(false);
		expect(controller.pendingPhase).toBeNull();

		// Stale timer callbacks are ignored after cancel.
		timers[1]?.callback();
		expect(controller.busy).toBe(false);

		view.screen = "setup";
		controller.sync();
		expect(controller.busy).toBe(false);
		expect(controller.pending).toBe(false);
	});

	it("steps through actions and honors fast/invalidated session schedules", () => {
		const { controller, timers, view, executedCount } = setup();
		controller.sync();
		const first = timers[0];
		first?.callback();
		expect(executedCount()).toBe(1);
		expect(view.state?.phase).toBe("awaiting-end-turn");
		expect(timers[1]?.delay).toBe(AI_STEP_DELAY_MS.normal);

		view.speed = "fast";
		controller.sync();
		expect(timers[2]?.delay).toBe(AI_STEP_DELAY_MS.fast);
		expect(timers[1]?.cancelled).toBe(true);

		timers[2]?.callback();
		expect(executedCount()).toBe(2);
		// Fake executor moved play to a human seat, so the controller goes idle.
		expect(controller.busy).toBe(false);
		expect(controller.pending).toBe(false);
	});

	it("uses zero-delay instant steps under reduced motion and skips human turns", () => {
		const { controller, timers, view } = setup({ reducedMotion: true });
		controller.sync();
		expect(timers[0]?.delay).toBe(0);
		controller.cancel();

		const humanView: AiTurnView = {
			...view,
			state: view.state
				? {
						...view.state,
						players: view.state.players.map((player) => ({
							...player,
							controller: "human" as const,
							aiProfile: null,
						})),
					}
				: null,
		};
		const human = setup(humanView);
		human.controller.sync();
		expect(human.controller.busy).toBe(false);
		expect(human.timers).toHaveLength(0);
	});
});
