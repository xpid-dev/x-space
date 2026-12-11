import { expect, type Page, test } from "@playwright/test";

interface TrackedErrors {
	errors: string[];
}

function trackErrors(page: Page): TrackedErrors {
	const tracked: TrackedErrors = { errors: [] };
	page.on("pageerror", (err) => tracked.errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") tracked.errors.push(msg.text());
	});
	return tracked;
}

async function loadGame(page: Page): Promise<TrackedErrors> {
	const tracked = trackErrors(page);
	await page.goto("/");
	await page.waitForFunction(() => "__SPACE_MONOPOLY__" in window);
	await expect(page.getByTestId("game-board")).toBeVisible();
	return tracked;
}

function snapshot(page: Page) {
	return page.evaluate(() => {
		const state = window.__SPACE_MONOPOLY__.getState();
		return {
			currentPlayerIndex: state.currentPlayerIndex,
			turnNumber: state.turnNumber,
			phase: state.phase,
			players: state.players.map((p) => ({
				id: p.id,
				position: p.position,
				credits: p.credits,
				inBlackHole: p.inBlackHole,
			})),
		};
	});
}

async function script(page: Page, playerIndex: number, position: number, dice: number[]) {
	await page.evaluate(
		({ playerIndex, position, dice }) => {
			window.__SPACE_MONOPOLY__.teleport(playerIndex, position);
			window.__SPACE_MONOPOLY__.setDiceQueue(dice);
		},
		{ playerIndex, position, dice },
	);
}

function tile(page: Page, index: number) {
	return page.locator(`[data-space-index="${index}"]`);
}

/** Dismiss the purchase prompt after landing on an unowned space. */
async function passOffer(page: Page) {
	await expect(page.getByTestId("purchase-dialog")).toBeVisible();
	await page.getByTestId("pass-button").click();
}

/** Drive the Graphics Mode toggle to an explicit mode (idempotent). */
async function ensureMode(page: Page, mode: "classic" | "enhanced") {
	const toggle = page.getByTestId("graphics-toggle");
	const current = await toggle.getAttribute("data-mode");
	if (current !== mode) await toggle.click();
	await expect(toggle).toHaveAttribute("data-mode", mode);
}

/** Instrument rAF/cAF so the test can prove animation loops stop cleanly. */
async function instrumentFrameLoop(page: Page) {
	await page.addInitScript(() => {
		const w = window as unknown as Record<string, unknown>;
		const nativeRaf = window.requestAnimationFrame.bind(window);
		const nativeCaf = window.cancelAnimationFrame.bind(window);
		const pending = new Set<number>();
		w.__rafCount = 0;
		window.requestAnimationFrame = (cb: FrameRequestCallback): number => {
			w.__rafCount = (w.__rafCount as number) + 1;
			const id = nativeRaf((time) => {
				pending.delete(id);
				cb(time);
			});
			pending.add(id);
			return id;
		};
		window.cancelAnimationFrame = (id: number) => {
			pending.delete(id);
			return nativeCaf(id);
		};
		w.__rafPending = () => pending.size;
	});
}

/** True once the page has issued at least one animation frame. */
function framesStarted(page: Page) {
	return page.waitForFunction(() => (window as unknown as { __rafCount: number }).__rafCount > 0);
}

test.describe("Graphics Mode toggle", () => {
	test("toggles mid-game without resetting game state", async ({ page }) => {
		const { errors } = await loadGame(page);
		await ensureMode(page, "classic");

		// Build a real mid-game position: P0 rolls to Andromeda, ends turn.
		await script(page, 0, 0, [1, 2]);
		await page.getByTestId("roll-button").click();
		await passOffer(page);
		await page.getByTestId("end-turn-button").click();
		const before = await snapshot(page);
		expect(before.currentPlayerIndex).toBe(1);
		expect(before.players[0].position).toBe(3);

		// Switch to Enhanced: the canvas backdrop and animation layer mount.
		await ensureMode(page, "enhanced");
		await expect(page.getByTestId("space-backdrop")).toBeVisible();
		await expect(page.getByTestId("ship-anim-layer")).toBeVisible();
		expect(await snapshot(page)).toEqual(before);

		// Switch back to Classic: both layers unmount, state is untouched.
		await ensureMode(page, "classic");
		await expect(page.getByTestId("space-backdrop")).toHaveCount(0);
		await expect(page.getByTestId("ship-anim-layer")).toHaveCount(0);
		expect(await snapshot(page)).toEqual(before);

		// Flip again to prove repeated toggling is safe mid-game.
		await ensureMode(page, "enhanced");
		await ensureMode(page, "classic");
		expect(await snapshot(page)).toEqual(before);

		// The game itself continues correctly after all the toggling.
		await ensureMode(page, "enhanced");
		await script(page, 1, 0, [1, 2]);
		await page.getByTestId("roll-button").click();
		await expect(tile(page, 3)).toHaveAttribute("data-players", "0,1");
		expect(errors).toEqual([]);
	});

	test("persists the chosen mode across reloads", async ({ page }) => {
		const { errors } = await loadGame(page);
		await script(page, 0, 0, [1, 2]);
		await page.getByTestId("roll-button").click(); // writes an auto-save
		await passOffer(page);
		await page.getByTestId("end-turn-button").click();

		await ensureMode(page, "enhanced");
		await page.reload();
		await page.waitForFunction(() => "__SPACE_MONOPOLY__" in window);

		// The in-progress match offers to resume; the mode survives the reload.
		await expect(page.getByTestId("resume-dialog")).toBeVisible();
		await expect(page.getByTestId("graphics-toggle")).toHaveAttribute("data-mode", "enhanced");
		await page.getByTestId("resume-load-button").click();

		const state = await snapshot(page);
		expect(state.currentPlayerIndex).toBe(1);
		expect(state.players[0].position).toBe(3);
		await expect(page.getByTestId("space-backdrop")).toBeVisible();
		expect(errors).toEqual([]);
	});
});

test.describe("Enhanced Visuals effects", () => {
	test("steps the ship tile-by-tile along the board", async ({ page }) => {
		const { errors } = await loadGame(page);
		await ensureMode(page, "enhanced");

		await script(page, 0, 0, [1, 2]);
		await page.getByTestId("roll-button").click();

		// The animated overlay ship is in flight…
		const ship = page.getByTestId("anim-ship");
		await expect(ship).toBeVisible();
		await expect(ship).toHaveAttribute("data-player", "0");

		// …and the static tile token takes over once it lands.
		await expect(tile(page, 3)).toHaveAttribute("data-players", "0");
		await expect(ship).toHaveCount(0);
		expect(errors).toEqual([]);
	});

	test("plays the hyperspace streak on a wormhole warp", async ({ page }) => {
		const { errors } = await loadGame(page);
		await ensureMode(page, "enhanced");

		await script(page, 0, 5, [1, 1]); // 5 → 7 → warp to 21
		await page.getByTestId("roll-button").click();

		await expect(page.getByTestId("warp-streak")).toBeVisible();
		await expect(tile(page, 21)).toHaveAttribute("data-players", "0");
		expect(errors).toEqual([]);
	});

	test("floats the +200 CR badge when passing Earth", async ({ page }) => {
		const { errors } = await loadGame(page);
		await ensureMode(page, "enhanced");

		await script(page, 0, 26, [1, 3]); // 26 → 2, passing Earth
		await page.getByTestId("roll-button").click();

		await expect(page.getByTestId("flyby-badge")).toBeVisible();
		await expect(page.getByTestId("flyby-badge")).toHaveText("+200 CR");
		await expect(page.getByTestId("active-credits")).toHaveText("1700¢");
		expect(errors).toEqual([]);
	});

	test("spins the vortex ring when captured by the Black Hole", async ({ page }) => {
		const { errors } = await loadGame(page);
		await ensureMode(page, "enhanced");

		await script(page, 0, 12, [1, 1]); // 12 → 14, captured
		await page.getByTestId("roll-button").click();

		await expect(page.getByTestId("blackhole-vortex")).toBeVisible();
		await expect(tile(page, 14)).toHaveAttribute("data-in-black-hole", "true");
		expect(errors).toEqual([]);
	});
});

test.describe("prefers-reduced-motion", () => {
	test.use({ reducedMotion: "reduce" });

	test("defaults to Classic HUD with no animated layers", async ({ page }) => {
		const { errors } = await loadGame(page);

		await expect(page.getByTestId("graphics-toggle")).toHaveAttribute("data-mode", "classic");
		await expect(page.getByTestId("space-backdrop")).toHaveCount(0);
		await expect(page.getByTestId("ship-anim-layer")).toHaveCount(0);
		expect(errors).toEqual([]);
	});

	test("disables heavy animations even when Enhanced is opted into", async ({ page }) => {
		const { errors } = await loadGame(page);
		await ensureMode(page, "enhanced");

		// The backdrop mounts as a static frame with no animation loop.
		await expect(page.getByTestId("space-backdrop")).toHaveAttribute("data-animated", "false");

		// A wormhole roll resolves instantly: no stepping ship, no streak.
		await script(page, 0, 5, [1, 1]);
		await page.getByTestId("roll-button").click();
		await expect(tile(page, 21)).toHaveAttribute("data-players", "0");
		await expect(page.getByTestId("anim-ship")).toHaveCount(0);
		await expect(page.getByTestId("warp-streak")).toHaveCount(0);
		expect(errors).toEqual([]);
	});
});

test.describe("animation teardown", () => {
	test("pauses on tab hide, cancels cleanly on toggle and never leaks frames", async ({ page }) => {
		await instrumentFrameLoop(page);
		const { errors } = await loadGame(page);
		await ensureMode(page, "enhanced");

		// The backdrop loop is running.
		await expect(page.getByTestId("space-backdrop")).toBeVisible();
		await framesStarted(page);

		// Hiding the tab pauses the loop: no further frames are issued.
		await page.evaluate(() => {
			Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
			Object.defineProperty(document, "visibilityState", {
				configurable: true,
				get: () => "hidden",
			});
			document.dispatchEvent(new Event("visibilitychange"));
		});
		const pausedQuiet = await page.evaluate(
			() =>
				new Promise<boolean>((resolve) => {
					const w = window as unknown as { __rafCount: number };
					const before = w.__rafCount;
					setTimeout(() => resolve(w.__rafCount === before), 450);
				}),
		);
		expect(pausedQuiet).toBe(true);

		// Revealing the tab resumes it.
		await page.evaluate(() => {
			Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
			Object.defineProperty(document, "visibilityState", {
				configurable: true,
				get: () => "visible",
			});
			document.dispatchEvent(new Event("visibilitychange"));
		});
		const resumed = await page.evaluate(
			() =>
				new Promise<boolean>((resolve) => {
					const w = window as unknown as { __rafCount: number };
					const before = w.__rafCount;
					setTimeout(() => resolve(w.__rafCount > before), 450);
				}),
		);
		expect(resumed).toBe(true);

		// Toggling to Classic tears the whole layer down: zero pending frames
		// and a fully quiescent frame clock afterwards.
		await ensureMode(page, "classic");
		await expect(page.getByTestId("space-backdrop")).toHaveCount(0);
		const pendingAfterOff = await page.evaluate(() =>
			(window as unknown as { __rafPending: () => number }).__rafPending(),
		);
		expect(pendingAfterOff).toBe(0);
		const stoppedQuiet = await page.evaluate(
			() =>
				new Promise<boolean>((resolve) => {
					const w = window as unknown as { __rafCount: number };
					const before = w.__rafCount;
					setTimeout(() => resolve(w.__rafCount === before), 450);
				}),
		);
		expect(stoppedQuiet).toBe(true);

		// Repeated toggling plus a fresh game must not resurrect any loop.
		for (let i = 0; i < 3; i++) {
			await ensureMode(page, "enhanced");
			await ensureMode(page, "classic");
		}
		await page.getByTestId("new-game-3").click();
		await expect(page.getByTestId("ship-anim-layer")).toHaveCount(0);
		const finalPending = await page.evaluate(() =>
			(window as unknown as { __rafPending: () => number }).__rafPending(),
		);
		expect(finalPending).toBe(0);
		expect(errors).toEqual([]);
	});
});
