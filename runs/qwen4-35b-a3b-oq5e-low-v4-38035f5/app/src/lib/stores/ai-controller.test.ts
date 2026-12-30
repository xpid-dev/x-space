/**
 * M6 AI turn-controller unit tests (docs/7-milestone-ai-opponents.md §3).
 *
 * The controller is view-layer runes code, so the tests install a minimal
 * `window` shim (localStorage + matchMedia) before dynamically importing the
 * module, then drive it with Vitest fake timers over a scripted AiTurnHost.
 * Covers: loop start/handoff, control locking (aiActive), leak-free cancel()
 * (zero surviving timer handles), settle-polling, and the persisted speed
 * preference.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AiAction, AiSeatConfig } from "$lib/engine/ai";
import { createGame } from "$lib/engine/game";
import type { GameState } from "$lib/engine/types";
import type { AiTurnHost } from "./ai-controller.svelte";

class MemoryStorage implements Storage {
	private map = new Map<string, string>();
	get length(): number {
		return this.map.size;
	}
	key(index: number): string | null {
		return [...this.map.keys()][index] ?? null;
	}
	getItem(key: string): string | null {
		return this.map.get(key) ?? null;
	}
	setItem(key: string, value: string): void {
		this.map.set(key, value);
	}
	removeItem(key: string): void {
		this.map.delete(key);
	}
	clear(): void {
		this.map.clear();
	}
}

const AI_SEAT: AiSeatConfig = { controller: "ai", profile: "aggressive" };
const HUMAN_SEAT: AiSeatConfig = { controller: "human", profile: "conservative" };

interface ScriptedHost extends AiTurnHost {
	readonly executed: AiAction[];
	settle(): void;
	setSettled(value: boolean): void;
	pushState(state: GameState): void;
}

function makeHost(initial: GameState, seats: readonly AiSeatConfig[]): ScriptedHost {
	const executed: AiAction[] = [];
	let current: GameState | null = initial;
	let settled = true;
	// Scripted transitions: each executed action advances the host to the next state.
	const script: GameState[] = [];
	const host: ScriptedHost = {
		executed,
		aiState: () => current,
		aiSettled: () => settled,
		seatConfigs: () => seats,
		aiRngStream: () => null,
		aiExecute(action: AiAction) {
			executed.push(action);
			const next = script.shift();
			if (next !== undefined) {
				current = next;
			}
		},
		settle() {
			settled = true;
		},
		setSettled(value: boolean) {
			settled = value;
		},
		pushState(state: GameState) {
			script.push(state);
		},
	};
	return host;
}

let storage: MemoryStorage;

beforeEach(() => {
	storage = new MemoryStorage();
	(globalThis as unknown as { window: unknown }).window = {
		localStorage: storage,
		matchMedia: () => ({
			matches: false,
			addEventListener: () => {},
			removeEventListener: () => {},
		}),
	};
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
	delete (globalThis as unknown as { window?: unknown }).window;
});

describe("AI turn controller", () => {
	it("drives AI beats and hands the bridge back to a human seat", async () => {
		const { aiController } = await import("./ai-controller.svelte");
		aiController.cancel();
		const rollState = createGame(2);
		const host = makeHost(rollState, [AI_SEAT, HUMAN_SEAT]);
		// Script: after "roll" the match sits in awaiting-end; after "end-turn" the
		// bridge belongs to the human seat → the loop must stop.
		host.pushState({ ...rollState, phase: "awaiting-end" });
		// After the AI ends its turn the bridge passes to seat 1 (human) → loop stops.
		host.pushState({ ...rollState, phase: "awaiting-roll", currentPlayerIndex: 1 });
		aiController.attach(host);
		aiController.setSpeed("normal");

		aiController.notify();
		expect(aiController.aiActive).toBe(true);
		// First beat executes synchronously (state settled).
		expect(host.executed).toEqual([{ kind: "roll" }]);

		// Normal pacing: one readable beat between commands.
		await vi.advanceTimersByTimeAsync(600);
		expect(host.executed).toEqual([{ kind: "roll" }, { kind: "end-turn" }]);

		await vi.advanceTimersByTimeAsync(600);
		// Human seat now commands — loop exits, control unlocks, no more actions.
		expect(aiController.aiActive).toBe(false);
		await vi.advanceTimersByTimeAsync(5_000);
		expect(host.executed).toHaveLength(2);
		aiController.cancel();
	});

	it("cancel() leaves zero surviving timer handles (mid-AI-turn New Game)", async () => {
		const { aiController } = await import("./ai-controller.svelte");
		aiController.cancel();
		const rollState = createGame(2);
		const host = makeHost(rollState, [AI_SEAT]);
		host.pushState({ ...rollState, phase: "awaiting-end" });
		host.pushState({ ...rollState, phase: "awaiting-end" });
		aiController.attach(host);

		aiController.notify();
		expect(host.executed).toEqual([{ kind: "roll" }]);
		// Mid-beat cancel (the AI is waiting out its 600ms pacing beat).
		aiController.cancel();
		expect(aiController.aiActive).toBe(false);
		expect(vi.getTimerCount()).toBe(0);

		await vi.advanceTimersByTimeAsync(10_000);
		// No orphaned beats fired after the cancel.
		expect(host.executed).toHaveLength(1);
		expect(vi.getTimerCount()).toBe(0);
	});

	it("polls until the choreography settles before deciding", async () => {
		const { aiController } = await import("./ai-controller.svelte");
		aiController.cancel();
		const rollState = createGame(2);
		const host = makeHost(rollState, [AI_SEAT]);
		aiController.attach(host);
		// Simulate an in-flight roll: the bridge is busy until the director settles.
		host.setSettled(false);

		aiController.notify();
		await vi.advanceTimersByTimeAsync(2_000);
		expect(host.executed).toEqual([]);
		host.setSettled(true);

		await vi.advanceTimersByTimeAsync(200);
		expect(host.executed).toEqual([{ kind: "roll" }]);
		aiController.cancel();
	});

	it("notify() is a no-op for human seats, frozen matches, and empty bridges", async () => {
		const { aiController } = await import("./ai-controller.svelte");
		aiController.cancel();
		const state = createGame(2);

		const humanHost = makeHost(state, [HUMAN_SEAT, HUMAN_SEAT]);
		aiController.attach(humanHost);
		aiController.notify();
		expect(aiController.aiActive).toBe(false);
		expect(humanHost.executed).toEqual([]);

		const frozenHost = makeHost({ ...state, winnerId: 0 }, [AI_SEAT]);
		aiController.attach(frozenHost);
		aiController.notify();
		expect(frozenHost.executed).toEqual([]);

		const emptyHost = makeHost(state, [AI_SEAT]);
		emptyHost.aiState = () => null;
		aiController.attach(emptyHost);
		aiController.notify();
		expect(emptyHost.executed).toEqual([]);
		aiController.cancel();
	});

	it("persists the AI speed preference (Normal ↔ Fast)", async () => {
		const { aiController } = await import("./ai-controller.svelte");
		aiController.cancel();
		expect(aiController.speed).toBe("normal");
		aiController.toggleSpeed();
		expect(aiController.speed).toBe("fast");
		expect(storage.getItem("x-space.ai-speed.v1")).toBe("fast");
		aiController.toggleSpeed();
		expect(aiController.speed).toBe("normal");
		expect(storage.getItem("x-space.ai-speed.v1")).toBe("normal");
	});

	it("Fast pacing compresses beats to ~0.4×", async () => {
		const { aiController } = await import("./ai-controller.svelte");
		aiController.cancel();
		const rollState = createGame(2);
		const host = makeHost(rollState, [AI_SEAT, AI_SEAT]);
		host.pushState({ ...rollState, phase: "awaiting-end" });
		host.pushState({ ...rollState, phase: "awaiting-roll", currentPlayerIndex: 1 });
		aiController.attach(host);
		aiController.setSpeed("fast");

		aiController.notify();
		expect(host.executed).toEqual([{ kind: "roll" }]);
		// 240ms is enough for one Fast beat; 600ms would be two.
		await vi.advanceTimersByTimeAsync(240);
		expect(host.executed).toHaveLength(2);
		aiController.cancel();
	});
});
