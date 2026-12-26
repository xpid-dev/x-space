import { describe, expect, test } from "vitest";
import { StarfieldLoop, type StarLoopHarness } from "./star-loop";

/** Fake frame pump — injectable so the exact lifecycle is assertable. */
function fakeHarness() {
	let nextId = 0;
	const pending = new Map<number, (time: number) => void>();
	const visibilityListeners = new Set<() => void>();
	let hidden = false;
	const harness: StarLoopHarness & {
		pendingCount(): number;
		listenerCount(): number;
		tick(time: number): void;
		setHidden(next: boolean): void;
	} = {
		requestFrame: (cb) => {
			nextId += 1;
			pending.set(nextId, cb);
			return nextId;
		},
		cancelFrame: (id) => {
			pending.delete(id);
		},
		isHidden: () => hidden,
		onVisibilityChange: (cb) => {
			visibilityListeners.add(cb);
			return () => {
				visibilityListeners.delete(cb);
			};
		},
		pendingCount: () => pending.size,
		listenerCount: () => visibilityListeners.size,
		tick: (time) => {
			const callbacks = [...pending.values()];
			pending.clear();
			for (const cb of callbacks) cb(time);
		},
		setHidden: (next) => {
			hidden = next;
			for (const cb of [...visibilityListeners]) cb();
		},
	};
	return harness;
}

describe("StarfieldLoop", () => {
	test("start arms exactly one pending frame; each tick draws once and re-arms", () => {
		const harness = fakeHarness();
		let draws = 0;
		const loop = new StarfieldLoop(harness);
		loop.start(() => {
			draws += 1;
		});
		expect(harness.pendingCount()).toBe(1);
		expect(loop.activeCount).toBe(1);

		harness.tick(16);
		expect(draws).toBe(1);
		expect(harness.pendingCount()).toBe(1); // re-armed, never a storm

		harness.tick(32);
		expect(draws).toBe(2);
		expect(harness.pendingCount()).toBe(1);
	});

	test("start is idempotent — a second start never duplicates the loop", () => {
		const harness = fakeHarness();
		const loop = new StarfieldLoop(harness);
		loop.start(() => {});
		loop.start(() => {});
		expect(harness.pendingCount()).toBe(1);
	});

	test("destroy cancels the pending frame and removes the listener", () => {
		const harness = fakeHarness();
		const loop = new StarfieldLoop(harness);
		loop.start(() => {});
		expect(harness.pendingCount()).toBe(1);
		expect(harness.listenerCount()).toBe(1);

		loop.destroy();
		expect(harness.pendingCount()).toBe(0);
		expect(harness.listenerCount()).toBe(0);
		expect(loop.activeCount).toBe(0);
		expect(loop.isActive).toBe(false);

		// Further ticks must not resurrect the loop.
		harness.tick(48);
		expect(harness.pendingCount()).toBe(0);
	});

	test("hiding the document cancels the pending frame and stops drawing", () => {
		const harness = fakeHarness();
		let draws = 0;
		const loop = new StarfieldLoop(harness);
		loop.start(() => {
			draws += 1;
		});
		expect(harness.pendingCount()).toBe(1);

		harness.setHidden(true);
		expect(harness.pendingCount()).toBe(0);
		expect(loop.activeCount).toBe(0);

		harness.tick(64); // nothing left to fire
		expect(draws).toBe(0);
	});

	test("showing the document resumes exactly one pending frame", () => {
		const harness = fakeHarness();
		let draws = 0;
		const loop = new StarfieldLoop(harness);
		loop.start(() => {
			draws += 1;
		});
		harness.setHidden(true);
		expect(harness.pendingCount()).toBe(0);

		harness.setHidden(false);
		expect(harness.pendingCount()).toBe(1); // resumed
		harness.tick(64);
		expect(draws).toBe(1);
	});

	test("a hidden document never schedules a frame — start must not arm one", () => {
		const harness = fakeHarness();
		harness.setHidden(true);
		let draws = 0;
		const loop = new StarfieldLoop(harness);
		loop.start(() => {
			draws += 1;
		});
		expect(harness.pendingCount()).toBe(0);
		harness.tick(16);
		expect(draws).toBe(0);
	});

	test("stop cancels the pending frame and listener without marking destroyed", () => {
		const harness = fakeHarness();
		const loop = new StarfieldLoop(harness);
		loop.start(() => {});
		loop.stop();
		expect(harness.pendingCount()).toBe(0);
		expect(harness.listenerCount()).toBe(0);
		expect(loop.isActive).toBe(false);
		// Restarting after stop is allowed and re-arms exactly one frame.
		loop.start(() => {});
		expect(harness.pendingCount()).toBe(1);
	});

	test("destroy is safe to call twice", () => {
		const harness = fakeHarness();
		const loop = new StarfieldLoop(harness);
		loop.start(() => {});
		expect(() => {
			loop.destroy();
			loop.destroy();
		}).not.toThrow();
		expect(harness.pendingCount()).toBe(0);
	});
});
