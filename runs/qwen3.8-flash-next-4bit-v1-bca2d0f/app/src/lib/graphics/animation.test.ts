import { describe, expect, it } from "vitest";
import {
	collectFrameGap,
	createFrameDriver,
	DOZE_AFTER_MS,
	FRAME_SAMPLE_MIN,
	type FrameClock,
	frameSample,
	SMOOTH_FRAME_MS,
	sampleFps,
	TRUSTED_GAP_MS,
	watchTab,
} from "./animation";

/**
 * A `requestAnimationFrame` queue a test can drain.
 *
 * Every timing assertion in this file runs on a *scripted* clock, so no test has to
 * sleep, and the driver's one job — decide frame by frame whether anything is still
 * moving, and hand its `requestAnimationFrame` id back when it is not — stays
 * checkable. `outstanding` is the number of ids it still owes the browser, which is
 * the only fact that can tell a teardown from a loop that was left in the queue.
 */
class ScriptClock implements FrameClock {
	#time = 0;
	#handle = 0;
	#queue: { id: number; at: number; callback: (time: number) => void }[] = [];

	/** The paint times that were actually delivered (a stalled tab delivers nothing). */
	#delivered: number[] = [];

	/** Frames that were queued and never delivered (a torn-down loop owes none). */
	get outstanding(): number {
		return this.#queue.length;
	}

	now = (): number => this.#time;

	schedule = (callback: (time: number) => void, delay: number): number => {
		this.#handle += 1;

		this.#queue.push({ id: this.#handle, at: this.#time + delay, callback });

		return this.#handle;
	};

	cancel = (handle: number): void => {
		this.#queue = this.#queue.filter((frame) => frame.id !== handle);
	};

	/** Deliver the next frame, `gap` milliseconds after the one before it. */
	frame(gap = SMOOTH_FRAME_MS): void {
		const due = this.#queue[0];
		if (due === undefined) return;

		this.#time += gap;

		this.#queue = this.#queue.filter((frame) => frame.id !== due.id);
		this.#delivered.push(this.#time);

		due.callback(this.#time);
	}

	/** Deliver `count` frames, and hand back how many actually arrived. */
	run(count: number, gap = SMOOTH_FRAME_MS): number {
		const before = this.#delivered.length;

		for (let index = 0; index < count; index += 1) this.frame(gap);

		return this.#delivered.length - before;
	}
}

/** One paint loop, driving a board that is either moving or not. */
function loop(moving: boolean, gap = SMOOTH_FRAME_MS) {
	const clock = new ScriptClock();
	const painted: number[] = [];

	const driver = createFrameDriver(
		{
			inspect: (time) => painted.push(time),
			moving: () => moving,
		},
		clock,
	);

	return { clock, driver, painted, gap };
}

describe("the board's one repaint loop", () => {
	it("parks itself once the board has nothing moving on it", () => {
		const { clock, driver, painted } = loop(false);

		driver.start();
		const delivered = clock.run(24);

		// A quiet board gets *some* repaints (the sky still has to be redrawn after a
		// resize) and then nothing at all: the loop goes to sleep, and the frame it was
		// waiting on is cancelled rather than left in the queue.
		expect(delivered).toBeGreaterThan(0);
		expect(delivered).toBeLessThan(24);
		expect(driver.running).toBe(false);
		expect(clock.outstanding).toBe(0);
		// The one frame that was still queued when the loop parked itself is *dropped*:
		// a frame that arrives late is not travel, and a torn-down loop owes no ids.
		expect(painted.length).toBeLessThanOrEqual(delivered);
	});

	it("keeps painting while the board still says something is moving", () => {
		const { clock, driver } = loop(true);

		driver.start();
		clock.run(12);

		expect(driver.running).toBe(true);
		expect(driver.fps).toBe(60);
	});

	it("drops a frame that arrives after the loop was stopped", () => {
		const { clock, driver, painted } = loop(true);

		driver.start();
		clock.run(2);

		const before = painted.length;
		driver.stop();
		clock.run(6);

		expect(painted.length).toBe(before);
		expect(driver.running).toBe(false);
		// Nothing is outstanding, because `stop()` cancelled the frame that was queued.
		expect(clock.outstanding).toBe(0);
		expect(driver.cancels).toBe(1);
	});

	it("goes straight back to sleep when it is woken on a board that is not moving", () => {
		const { clock, driver, painted } = loop(false);

		driver.start();
		clock.run(4);

		driver.doze(0);
		driver.start();
		clock.run(12);

		// Woken on a board that has nothing moving on it, it went straight back to
		// sleep instead of repainting a still image for the rest of the match.
		expect(driver.running).toBe(false);
		expect(clock.outstanding).toBe(0);
	});

	it("never replays a stall as travel, and never rewinds the clock on a wake-up", () => {
		const clock = new ScriptClock();
		const gaps: number[][] = [];
		const record: number[] = [];

		const driver = createFrameDriver(
			{
				inspect: (time, gap) => {
					record.push(time);
					gaps.push([gap]);
				},
				moving: () => true,
			},
			clock,
		);

		driver.start();
		clock.run(2);

		// Nine seconds of hidden tab, then the tab comes back.
		clock.run(1, 9_000);
		clock.run(2);

		// Every frame was painted *at* its own clock time, and no gap was ever handed
		// on as travel, so the void resumes where it left off instead of unwinding.
		expect(new Set(record).size).toBe(record.length);
		expect(Math.max(...gaps.flat())).toBeLessThanOrEqual(TRUSTED_GAP_MS);
	});
});

describe("what a frame gap is allowed to prove", () => {
	it("refuses to guess a refresh rate from three frames", () => {
		let sample = frameSample();

		for (let index = 0; index < FRAME_SAMPLE_MIN - 1; index += 1) {
			sample = collectFrameGap(SMOOTH_FRAME_MS, sample);
		}

		expect(sampleFps(sample)).toBeNull();

		sample = collectFrameGap(SMOOTH_FRAME_MS, sample);

		expect(sampleFps(sample)).toBe(60);
	});

	it("treats a burst of dropped frames as the end of a run, not as a slow display", () => {
		let sample = frameSample();

		for (let index = 0; index < 12; index += 1) {
			sample = collectFrameGap(120, sample);
		}

		// 120 ms per frame is a stall: it restarts the run instead of proving the
		// panel runs at eight frames a second, so a replay seeded in a hidden tab is
		// never punished as a weak machine.
		expect(sampleFps(sample)).toBeNull();
		expect(sample.gaps).toEqual([]);
	});
});

describe("watching the tab", () => {
	it("hands the listener back, which is the only way a teardown can be checked", () => {
		const hooked: (() => void)[] = [];
		const unhooked: (() => void)[] = [];
		const seen: string[] = [];

		const tab = {
			visibilityState: () => "hidden" as const,
			on: (listener: () => void) => hooked.push(listener),
			off: (listener: () => void) => unhooked.push(listener),
		};

		const stop = watchTab(tab, () => seen.push("paint"));

		// A loop created in a background tab starts asleep.
		expect(seen).toEqual(["paint"]);
		expect(hooked).toHaveLength(1);

		stop();

		expect(unhooked).toHaveLength(1);
		expect(unhooked[0]).toBe(hooked[0]);
	});
});

it("measures a frame gap against the display, not against the wall clock", () => {
	expect(SMOOTH_FRAME_MS).toBeGreaterThan(16);
	expect(SMOOTH_FRAME_MS).toBeLessThan(18);
	expect(TRUSTED_GAP_MS).toBeGreaterThan(SMOOTH_FRAME_MS * 2);
	expect(DOZE_AFTER_MS).toBeGreaterThan(TRUSTED_GAP_MS);
});
