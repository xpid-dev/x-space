/**
 * Animation plumbing: the two things a canvas layer always gets wrong — *when* to
 * paint, and how to stop painting.
 *
 * Both helpers are DOM-free on purpose: a component that owns a `requestAnimationFrame`
 * loop has to be able to *prove* it cancelled it, and the only way to prove that in a
 * unit test is to hand the loop a scheduler someone else controls. `createFrameDriver`
 * is therefore driven by a `FrameClock` a test drives by hand, so the whole repaint
 * policy — idle parking, tab hiding, teardown during a fly-by — replays in
 * milliseconds with no wall-clock sleep and no real browser, while the Playwright
 * suite checks the same shape in a real browser against the production bundle.
 *
 * The rule this file exists to enforce: **one canvas, one `requestAnimationFrame`
 * chain.** A driver that has been stopped has *cancelled* the frame it was already
 * waiting on, rather than leaving another callback in the queue for the browser to
 * trip over, and that difference is the whole content of the milestone's leak check.
 */

/* -------------------------------------------------------------------------- */
/* Frame sampling                                                             */
/* -------------------------------------------------------------------------- */

/** One refresh probe, as the driver collected it: frame gaps, in strict frame order. */
export interface FrameSample {
	/** The gaps inside the run of on-time frames that is still being collected. */
	readonly gaps: readonly number[];
}

/** How many gaps a probe has to collect before the answer means anything. */
export const FRAME_SAMPLE_MIN = 4;

/** A frame gap this long or longer means the run of frames that contained it is over. */
export const FRAME_STALL_MS = 24;

/** One smooth display refresh, in milliseconds (what a refresh probe measures). */
export const SMOOTH_FRAME_MS = 1000 / 60;

/** Nothing has moved for this long, so stop asking for frames until something does. */
export const DOZE_AFTER_MS = 120;

/** A gap longer than this is a pause or a long idle, so it is never replayed as travel. */
export const TRUSTED_GAP_MS = Math.round(SMOOTH_FRAME_MS * 2.5);

/** A sample that has seen nothing. */
export function frameSample(): FrameSample {
	return { gaps: [] };
}

/**
 * Collect one frame gap.
 *
 * A *stalled* tab drops frames in bursts, and a single frame that arrives 900 ms
 * after its neighbour is the end of a burst rather than proof that the display runs
 * at two frames a second, so a gap at or above `FRAME_STALL_MS` restarts the run. A
 * sample that never gets past `FRAME_SAMPLE_MIN` on-time frames has not measured a
 * working refresh rate, which is exactly the difference between a replay that was
 * seeded while the tab was hidden and a machine that genuinely cannot paint.
 */
export function collectFrameGap(gap: number, sample: FrameSample): FrameSample {
	if (!Number.isFinite(gap) || gap <= 0 || gap >= FRAME_STALL_MS) return sample;

	return { gaps: [...sample.gaps, gap] };
}

/** The frame rate `sample` would sustain if it were representative, or `null`. */
export function sampleFps(sample: FrameSample): number | null {
	if (sample.gaps.length < FRAME_SAMPLE_MIN) return null;

	const total = sample.gaps.reduce((sum, gap) => sum + gap, 0);
	return Math.round(1000 / (total / sample.gaps.length));
}

/* -------------------------------------------------------------------------- */
/* Frame driver                                                               */
/* -------------------------------------------------------------------------- */

/** Where the animation clock lives (the page's own clock, or a fake one). */
export interface FrameClock {
	/** A monotonic clock, in milliseconds (the same clock `rAF` timestamps use). */
	now(): number;
	/** Ask for one frame `delay` milliseconds from now, and hand back its id. */
	schedule(callback: (time: number) => void, delay: number): number;
	/** Forget a frame that was never delivered (safe to call with a dead id). */
	cancel(id: number): void;
}

/** What the driver delivers to whoever owns it; it knows nothing about paint. */
export interface FrameSink {
	/** Deliver one frame, as a paint time (ms) and the gap that preceded it (ms). */
	inspect(time: number, gap: number): void;
	/** True while anything is actually moving, which is what keeps the loop awake. */
	moving(): boolean;
}

/** One live `requestAnimationFrame` chain, plus the switch that turns it off. */
export interface FrameDriver {
	/** `false` while nothing on the board is moving, or the loop has been stopped. */
	readonly running: boolean;
	/** The frame rate the refresh probe measured, or `null` while it measured nothing. */
	readonly fps: number | null;
	/** Frames handed to the sink (a woken loop repaints before it resumes). */
	readonly frames: number;
	/** Frames that were queued and then cancelled without ever being delivered. */
	readonly cancels: number;
	/** True while the board's own clock still has something moving. */
	moving(): boolean;
	/** How long this loop has been idle, in milliseconds (so a test can assert on it). */
	idle(): number;
	/** Ask for the next frame (and any frame after it) to be delivered. */
	start(): void;
	/** Stop, and cancel the frame that is already queued. */
	stop(): void;
	/**
	 * Park the loop after `idleMs` of nothing moving, and go straight back to sleep if
	 * it is woken while the board still says nothing is moving. Called instead of
	 * `stop()` for a *quiet* board, and the reason a `stop()` that a tab-hide swallows
	 * can never starve a woken page.
	 */
	doze(idleMs?: number): void;
	/** Forget everything (a fresh match, or a component coming off the page). */
	reset(): void;
}

/**
 * Run the board's *one* repaint loop against `clock`.
 *
 * A `requestAnimationFrame` timestamp is *not* a frame gap — it is a point on the
 * page's monotonic clock, and two frames that are 40 ms apart on that clock are still
 * 40 ms apart on the next paint — so the clock is handed in, and the driver decides
 * frame by frame whether anything is still moving.
 *
 * Three rules, all of them about not spinning:
 *
 * 1. a gap longer than `TRUSTED_GAP_MS` is a pause, not a frame: one repaint
 *    happens (the whole field has to be redrawn) and is never replayed as animation,
 *    then the loop parks itself if the board has nothing moving;
 * 2. a frame delivered *after* `stop()`/`doze()`/`reset()` is dropped without being
 *    delivered, and never queues a follow-up — that is how a hidden tab stops
 *    repainting, and how a canvas that came off the page stops leaking;
 * 3. a loop that is woken while `moving()` says nothing is moving goes straight back
 *    to sleep, so a `rAF` storm in a background tab costs nothing per frame.
 */
export function createFrameDriver(sink: FrameSink, clock: FrameClock): FrameDriver {
	let handle = -1;
	let running = false;
	let idle = 0;
	let last = -1;
	let frames = 0;
	let cancels = 0;
	let sample = frameSample();

	function cancel(): void {
		if (handle === -1) return;

		clock.cancel(handle);
		// A cancel is *not* a paint: `cancels` counts separately from `frames`,
		// because `frames` is the number of `fillRect` calls a test can look for,
		// while `cancels` is the number of `requestAnimationFrame` calls still sitting
		// in the browser's queue when the canvas came off the page — and only that
		// second number can tell you whether a loop was ever cancelled at all.
		cancels += 1;
		handle = -1;
	}

	function queue(): void {
		if (handle !== -1) return;

		handle = clock.schedule(deliver, 0);
	}

	function doze(idleMs: number = DOZE_AFTER_MS): void {
		idle = idleMs;
		stop();
	}

	function deliver(time: number): void {
		if (!running) return; // a frame that arrives after a `stop()` is dropped

		handle = -1; // this frame has been delivered, so there is nothing left to cancel

		const gap = last < 0 ? SMOOTH_FRAME_MS : time - last;

		if (gap > TRUSTED_GAP_MS) {
			// A wake-up, or the second frame after a pause, which still runs at the
			// *display's* rate: one paint happens anyway, and the animation that was
			// missed stays skipped rather than being replayed in one burst.
			last = -1;
			idle = 0;
			sample = frameSample();
			frames += 1;
			sink.inspect(Math.max(time, 0), SMOOTH_FRAME_MS);
			if (sink.moving()) queue();
			else doze();
			return;
		}

		last = time;
		sample = collectFrameGap(gap, sample);
		idle = sink.moving() ? 0 : idle + gap;

		if (idle >= DOZE_AFTER_MS) {
			// Nothing has moved for long enough that repainting is a waste of a frame.
			doze();
			return;
		}

		frames += 1;
		sink.inspect(Math.max(time, 0), gap);
		queue();
	}

	function start(): void {
		if (running) return;

		// A wake-up is not a rewind: `idle` and `sample` deliberately survive, or a
		// loop that keeps waking up would never doze again.
		running = true;
		last = -1;
		queue();
	}

	function stop(): void {
		running = false;
		idle = 0;
		last = -1;
		sample = frameSample();
		cancel();
	}

	function reset(): void {
		stop();
		frames = 0;
		cancels = 0;
	}

	return {
		get running() {
			return running;
		},
		get fps() {
			return sampleFps(sample);
		},
		get frames() {
			return frames;
		},
		get cancels() {
			return cancels;
		},
		moving: () => sink.moving(),
		idle: () => idle,
		start,
		stop,
		doze,
		reset,
	};
}

/* -------------------------------------------------------------------------- */
/* Visibility                                                                 */
/* -------------------------------------------------------------------------- */

/** A tab that can be hidden (a `Document` in a browser, anything at all in a test). */
export interface TabTarget {
	/** The current visibility of the whole tab (an element is never "hidden"). */
	visibilityState(): "hidden" | "visible";
	/** Start reacting to visibility changes. */
	on(listener: () => void): void;
	/** Stop reacting to them, and mean it: this is where a listener is handed back. */
	off(listener: () => void): void;
}

/**
 * Watch one tab, and hand every change — plus the state at mount — to `listener`.
 *
 * A `canvas` that cannot be seen does not need to be painted, so the canvas layer
 * stops its frame driver here as soon as the tab goes to the background, and brings it
 * back on the way. A component's `$effect` cleanup runs this function's return value,
 * which is what makes the teardown checkable rather than merely hoped for: the same
 * `Document` in, the same listener out.
 *
 * A hidden tab is *cheap* even without this helper (see `createFrameDriver`'s rules),
 * because a frame delivered to a hidden tab is dropped and a hidden page never asks
 * for the next one — but cheap is not free, and a page that hides a full-screen
 * `canvas` for ten minutes should spend that time doing nothing at all. This also
 * answers the visibility of a *tab*, never of an element: an `IntersectionObserver`
 * would tear the loop down as soon as the player scrolled past the board, which is the
 * opposite of what a backdrop loop is for.
 */
export function watchTab(target: TabTarget, listener: () => void): () => void {
	target.on(listener);

	// A loop that is created while the tab is in the background starts asleep, rather
	// than painting a frame the player cannot see and parking itself a moment later;
	// and a component that mounts and unmounts inside one `rAF` tick still hands its
	// listener back here rather than to a scheduler that never calls it.
	listener();

	return () => target.off(listener);
}
