/**
 * End-to-end movement coverage for the built static SPA (run against `vite preview`).
 *
 * Deterministic dice come through the `?e2e=1` seam (`window.__SM`) — never via
 * monkey-patched `Math.random` (docs/ENGINEERING.md §4). `settleToken` asserts
 * SETTLED token positions: the exact destination space plus a fully idle
 * animation state (`getAnimations()` empty) — deterministic and sleep-free.
 */

import { expect, type Page, test } from "@playwright/test";
import type { TestApi } from "$lib/stores/testSeam";

declare global {
	interface Window {
		__SM?: TestApi;
	}
}

/** Tracks console/page errors for the whole test (the acceptance bar is zero). */
function collectErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(`console: ${msg.text()}`);
	});
	return errors;
}

/** Waits until `token-p<index>` SETTLED at `space`: settled data-space AND no running animations. */
async function settleToken(page: Page, playerIndex: number, space: number): Promise<void> {
	await page.waitForFunction(
		([index, destination]) => {
			const token = document.querySelector<HTMLElement>(`[data-testid="token-p${index}"]`);
			if (!token) return false;
			return token.dataset.space === String(destination) && token.getAnimations().length === 0;
		},
		[playerIndex, space] as [number, number],
	);
}

/** Live centres of every ship token, in percentage points of the board box. */
function tokenCentres(page: Page): Promise<Record<string, { x: number; y: number }>> {
	return page.evaluate(() => {
		const board = document.querySelector<HTMLElement>("[data-testid=board-grid]");
		if (!board) throw new Error("board grid missing");
		const box = board.getBoundingClientRect();
		const result: Record<string, { x: number; y: number }> = {};
		const tokens = Array.from(document.querySelectorAll<HTMLElement>('[data-testid^="token-p"]'));
		for (const el of tokens) {
			const rect = el.getBoundingClientRect();
			const x = ((rect.left + rect.width / 2 - box.left) / box.width) * 100;
			const y = ((box.bottom - (rect.top + rect.height / 2)) / box.height) * 100;
			result[el.getAttribute("data-testid") ?? "?"] = { x, y };
		}
		return result;
	});
}

function forceRoll(page: Page, dice: [number, number]): Promise<unknown> {
	return page.evaluate(([a, b]) => window.__SM?.roll([a, b]), [dice[0], dice[1]]);
}

/**
 * Answer whatever action dialog is open with its "leave it alone" branch.
 * From M2 onward landing on certain spaces pauses the game for a decision
 * (Buy/Build prompts); movement fixtures only need the prompt gone, not answered.
 */
async function answerPrompts(page: Page): Promise<void> {
	const dialog = page.getByTestId("action-dialog");
	if (await dialog.isVisible()) {
		const skip = page.getByTestId("dialog-skip");
		if (await skip.isVisible()) {
			await skip.click();
		} else {
			await page.getByTestId("dialog-pass").click();
		}
	}
}

/** Opens the built app under the seam, starts a match, and waits for the board to mount. */
async function seedMatch(page: Page, players: number): Promise<void> {
	await page.goto("/?e2e=1");
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await page.evaluate((count) => window.__SM?.start(count), players);
	await expect(page.getByTestId("board-screen")).toBeVisible();
}

test("setup is the first screen and a 4-ship match docks every ship on Earth without overlap", async ({
	page,
}) => {
	const errors = collectErrors(page);

	// The app must OPEN on Setup — there is no path that skips it.
	await page.goto("/");
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await expect(page.getByTestId("roll-dice")).toHaveCount(0);

	await page.getByTestId("player-count-4").click();
	await page.getByTestId("start-game").click();
	await expect(page.getByTestId("board-screen")).toBeVisible();

	// All four ships start docked at Earth (space 0)…
	for (let i = 0; i < 4; i++) await settleToken(page, i, 0);

	// …inside the Earth cell, on four DISTINCT slots (2×2 sub-grid, no overlap).
	const centres = await tokenCentres(page);
	const entries = Object.values(centres);
	expect(entries).toHaveLength(4);
	for (const c of entries) {
		expect(c.x).toBeGreaterThan(86.5); // Earth cell — bottom-right corner
		expect(c.y).toBeLessThan(13.5);
	}
	for (let a = 0; a < 4; a++) {
		for (let b = a + 1; b < 4; b++) {
			const gap = Math.hypot(entries[a].x - entries[b].x, entries[a].y - entries[b].y);
			expect(gap).toBeGreaterThan(2.5); // ship dots (≈2.1 board-% wide) never touch
		}
	}
	expect(errors).toEqual([]);
});

test("ships loop the 28-space board, banking the +200 ₡ Earth grant on the wrap-around", async ({
	page,
}) => {
	const errors = collectErrors(page);
	await seedMatch(page, 2);

	// State setup: p0 teleports to the right-hand column (Triangulum, space 24)…
	await page.evaluate(() => window.__SM?.place(0, 24));
	await settleToken(page, 0, 24);

	// …then flies 10 spaces clockwise: 24 → wrap past Earth → land on space 6 (Phobos).
	await forceRoll(page, [4, 6]);
	await settleToken(page, 0, 6);
	await expect(page.getByTestId("token-p0")).toHaveAttribute("data-space", "6");

	const centres = await tokenCentres(page);
	expect(centres["token-p0"].y).toBeLessThan(13.5); // settled on the BOTTOM edge…
	expect(centres["token-p0"].x).toBeLessThan(25); // …travelling right → left (clockwise)

	// Passing Earth exactly once paid the grant: 1500 → 1700 (active = p0 still).
	await expect(page.getByTestId("hud-credits")).toHaveText("1,700 ₡");
	expect(errors).toEqual([]);
});

test("both Wormhole warps jump the ship straight across the central void", async ({ page }) => {
	const errors = collectErrors(page);
	await seedMatch(page, 2);

	// p0: space 1 → dice 6 → Wormhole Alpha (7) → warp chord → Wormhole Beta (21).
	await page.evaluate(() => window.__SM?.place(0, 1));
	await settleToken(page, 0, 1);
	await forceRoll(page, [3, 3]);
	await settleToken(page, 0, 21);
	const after = await tokenCentres(page);
	expect(after["token-p0"].x).toBeGreaterThan(86.5); // Beta — top-right corner cell
	expect(after["token-p0"].y).toBeGreaterThan(86.5);

	// Turn hands over to p1, who repeats the trick (15 → Beta → warp past Earth → Alpha).
	await page.getByTestId("end-turn").click();
	await expect(page.getByTestId("board-screen")).toHaveAttribute("data-active", "p1");
	await page.evaluate(() => window.__SM?.place(1, 15));
	await settleToken(page, 1, 15);
	await forceRoll(page, [3, 3]);
	await settleToken(page, 1, 7);
	await expect(page.getByTestId("token-p1")).toHaveAttribute("data-space", "7");
	// …including the +200 ₡ Earth grant (p1: 1500 → 1700 while active).
	await expect(page.getByTestId("hud-credits")).toHaveText("1,700 ₡");
	expect(errors).toEqual([]);
});

test("the Black Hole traps a direct hit, and burning fuel frees the ship to move again", async ({
	page,
}) => {
	const errors = collectErrors(page);
	await seedMatch(page, 2);

	// p0: space 9 → dice 5 → direct hit on the Event Horizon (space 14) → trapped.
	await page.evaluate(() => window.__SM?.place(0, 9));
	await settleToken(page, 0, 9);
	await forceRoll(page, [2, 3]);
	await settleToken(page, 0, 14);
	await expect(page.getByTestId("token-p0")).toHaveAttribute("data-space", "14");
	await expect(page.getByTestId("board-screen")).toHaveAttribute("data-phase", "action");

	// Hand over to p1 (who drifts harmlessly), then back to a HELD p0.
	await page.getByTestId("end-turn").click();
	await forceRoll(page, [2, 3]); // p1 rolls from Earth — Mars (5) is a deed now, so dismiss its prompt
	await settleToken(page, 1, 5);
	await answerPrompts(page); // pass on Mars (it stayed unclaimed) before handing over
	await page.getByTestId("end-turn").click();
	await expect(page.getByTestId("board-screen")).toHaveAttribute("data-active", "p0");

	// p0's turn: held ships may burn fuel… and do. The escape button disappears once paid.
	await expect(page.getByTestId("fuel-escape")).toBeVisible();
	await page.getByTestId("fuel-escape").click();
	await expect(page.getByTestId("fuel-escape")).toHaveCount(0);
	await expect(page.getByTestId("hud-credits")).toHaveText("1,450 ₡"); // 1500 − 50 fuel

	// Free at last: a full-speed run from the Event Horizon to the right-hand column.
	await forceRoll(page, [4, 4]);
	await settleToken(page, 0, 22);
	const centres = await tokenCentres(page);
	expect(centres["token-p0"].x).toBeGreaterThan(86.5); // right column, top→bottom side
	expect(centres["token-p0"].y).toBeGreaterThan(74); // second cell from the TOP of it
	expect(errors).toEqual([]);
});

test.describe("reduced motion", () => {
	test.use({ reducedMotion: "reduce" });

	test("ships move INSTANTLY when motion is reduced (same settled positions, no animations)", async ({
		page,
	}) => {
		const errors = collectErrors(page);
		await seedMatch(page, 2);

		await page.evaluate(() => window.__SM?.place(0, 24));
		await settleToken(page, 0, 24);
		await forceRoll(page, [4, 6]);
		// The settle probe resolved while `getAnimations()` stayed empty: instant re-render.
		await settleToken(page, 0, 6);
		await expect(page.getByTestId("token-p0")).toHaveAttribute("data-space", "6");

		const idle = await page.evaluate(() => {
			const token = document.querySelector<HTMLElement>('[data-testid="token-p0"]');
			return token ? token.getAnimations().length : -1;
		});
		expect(idle).toBe(0);
		expect(errors).toEqual([]);
	});
});
