/**
 * Milestone 1 E2E — movement, wrap-around, wormholes, and Black Hole behavior.
 *
 * Runs against the built preview at both the desktop and mobile-chromium
 * projects. Every movement assertion waits on the settled-state seam
 * (`window.__xspace.settled()`) and then uses web-first locator assertions on
 * settled `data-pos` attributes — never blind sleeps, never mid-animation
 * state. Hotseat seats alternate, so multi-roll scenarios interleave filler
 * turns for the opponent.
 */
import { expect, type Page, test } from "@playwright/test";
import type { XSpaceSeam } from "../../src/lib/stores/test-seam";

type Dice = readonly [number, number];

function trackErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launch(page: Page, players: 2 | 3 | 4 = 2): Promise<void> {
	await page.goto("/");
	// Setup is the first screen — there is no path that skips it.
	await expect(page.getByTestId("launch-mission")).toBeVisible();
	if (players !== 2) await page.getByTestId(`seat-${players - 1}`).click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("roll-dice")).toBeVisible();
}

async function seed(page: Page, rolls: readonly Dice[]): Promise<void> {
	await page.evaluate((queued: readonly Dice[]) => {
		const seam: XSpaceSeam | undefined = window.__xspace;
		if (!seam) throw new Error("window.__xspace test seam is missing");
		seam.setDiceQueue(queued);
	}, rolls);
}

/** Roll the active seat and wait for the choreography queue to drain. */
async function rollAndSettle(page: Page): Promise<void> {
	await page.getByTestId("roll-dice").click();
	await page.evaluate(() => {
		const seam: XSpaceSeam | undefined = window.__xspace;
		if (!seam) throw new Error("window.__xspace test seam is missing");
		return seam.settled();
	});
}

async function takeTurn(page: Page, dice: Dice, opts: { end?: boolean } = {}): Promise<void> {
	await seed(page, [dice]);
	await rollAndSettle(page);
	if (opts.end !== false) await page.getByTestId("end-turn").click();
}

test("setup launches a match and basic movement + turn rotation work", async ({ page }) => {
	const errors = trackErrors(page);
	await launch(page, 2);

	await takeTurn(page, [2, 3]); // P1 → sector 5
	await expect(page.getByTestId("token-0")).toHaveAttribute("data-pos", "5");
	await expect(page.getByTestId("dice-total")).toContainText("TOTAL 05");

	await takeTurn(page, [1, 1]); // P2 → sector 2 (doubles, still one roll)
	await expect(page.getByTestId("token-1")).toHaveAttribute("data-pos", "2");
	await expect(page.getByTestId("token-0")).toHaveAttribute("data-pos", "5");
	await expect(page.getByTestId("credits-0")).toHaveText("1500 CR");
	expect(errors).toEqual([]);
});

test("fleet size selection configures 2–4 seats", async ({ page }) => {
	const errors = trackErrors(page);
	await launch(page, 3);
	await expect(page.getByTestId("credits-0")).toBeVisible();
	await expect(page.getByTestId("credits-1")).toBeVisible();
	await expect(page.getByTestId("credits-2")).toBeVisible();
	await expect(page.getByTestId("token-3")).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("wrap-around 26 → 2 pays the Earth grant exactly once", async ({ page }) => {
	const errors = trackErrors(page);
	await launch(page, 2);

	await takeTurn(page, [6, 6]); // P1 → 12
	await takeTurn(page, [1, 1]); // P2 filler → 2
	await takeTurn(page, [6, 6]); // P1 → 24
	await takeTurn(page, [3, 4]); // P2 filler → 7 → warp 21
	await takeTurn(page, [1, 1]); // P1 → 26
	await takeTurn(page, [2, 3]); // P2 filler → 23
	await takeTurn(page, [1, 3], { end: false }); // P1 → 26 + 4 ≡ 2 (mod 28)

	await expect(page.getByTestId("token-0")).toHaveAttribute("data-pos", "2");
	await expect(page.getByTestId("credits-0")).toHaveText("1700 CR");
	expect(errors).toEqual([]);
});

test("Wormhole Alpha (07) warps to 21 without an Earth grant", async ({ page }) => {
	const errors = trackErrors(page);
	await launch(page, 2);

	await takeTurn(page, [3, 4], { end: false }); // 0 + 7 = 7 → warp → 21

	await expect(page.getByTestId("token-0")).toHaveAttribute("data-pos", "21");
	await expect(page.getByTestId("credits-0")).toHaveText("1500 CR");
	expect(errors).toEqual([]);
});

test("Wormhole Beta (21) warps to 07 and pays the warp-leg Earth grant", async ({ page }) => {
	const errors = trackErrors(page);
	await launch(page, 2);

	await takeTurn(page, [6, 6]); // P1 → 12
	await takeTurn(page, [1, 1]); // P2 filler → 2
	await takeTurn(page, [4, 5], { end: false }); // P1 → 12 + 9 = 21 → warp → 7

	await expect(page.getByTestId("token-0")).toHaveAttribute("data-pos", "7");
	await expect(page.getByTestId("credits-0")).toHaveText("1700 CR");
	expect(errors).toEqual([]);
});

test("Black Hole traps, holds, and frees on doubles", async ({ page }) => {
	const errors = trackErrors(page);
	await launch(page, 2);

	await takeTurn(page, [2, 4]); // P1 → 6
	await takeTurn(page, [1, 1]); // P2 filler → 2
	await takeTurn(page, [4, 4]); // P1 → 6 + 8 = 14 → captured
	await expect(page.getByTestId("token-0")).toHaveAttribute("data-mode", "captured");
	await expect(page.getByTestId("eh-badge-0")).toBeVisible();

	await takeTurn(page, [3, 4]); // P2 filler → warp 21
	await takeTurn(page, [1, 2]); // P1 trapped, non-doubles → held (still at 14)
	await expect(page.getByTestId("token-0")).toHaveAttribute("data-pos", "14");
	await expect(page.getByTestId("eh-badge-0")).toBeVisible();

	await takeTurn(page, [2, 2]); // P2 filler → 23
	await takeTurn(page, [5, 5], { end: false }); // P1 doubles → freed + 10 → 24

	await expect(page.getByTestId("token-0")).toHaveAttribute("data-mode", "docked");
	await expect(page.getByTestId("token-0")).toHaveAttribute("data-pos", "24");
	await expect(page.getByTestId("credits-0")).toHaveText("1500 CR");
	expect(errors).toEqual([]);
});

test("Black Hole paid fuel escape frees the ship in place", async ({ page }) => {
	const errors = trackErrors(page);
	await launch(page, 2);

	await takeTurn(page, [2, 4]); // P1 → 6
	await takeTurn(page, [1, 1]); // P2 filler → 2
	await takeTurn(page, [4, 4]); // P1 → 14 captured
	await takeTurn(page, [1, 2]); // P2 filler

	// P1's turn while trapped: fuel affordance is available before rolling.
	await expect(page.getByTestId("pay-fuel")).toBeVisible();
	await page.getByTestId("pay-fuel").click();
	await page.evaluate(() => {
		const seam: XSpaceSeam | undefined = window.__xspace;
		if (!seam) throw new Error("window.__xspace test seam is missing");
		return seam.settled();
	});

	await expect(page.getByTestId("token-0")).toHaveAttribute("data-pos", "14");
	await expect(page.getByTestId("credits-0")).toHaveText("1450 CR");
	await expect(page.getByTestId("roll-dice")).toBeVisible();

	await takeTurn(page, [2, 2], { end: false }); // freed → normal roll → 18
	await expect(page.getByTestId("token-0")).toHaveAttribute("data-pos", "18");
	expect(errors).toEqual([]);
});

test("Black Hole auto-pays fuel on the third trapped turn", async ({ page }) => {
	const errors = trackErrors(page);
	await launch(page, 2);

	await takeTurn(page, [2, 4]); // P1 → 6
	await takeTurn(page, [1, 1]); // P2 filler → 2
	await takeTurn(page, [4, 4]); // P1 → 14 captured

	await takeTurn(page, [3, 4]); // P2 filler → warp 21
	await takeTurn(page, [1, 2]); // P1 held (attempt 1)
	await expect(page.getByTestId("token-0")).toHaveAttribute("data-mode", "captured");

	await takeTurn(page, [2, 3]); // P2 filler → 25
	await takeTurn(page, [4, 5]); // P1 held (attempt 2)

	await takeTurn(page, [1, 1]); // P2 filler → 26
	await takeTurn(page, [1, 3], { end: false }); // P1 attempt 3 → auto-pay fuel

	await expect(page.getByTestId("token-0")).toHaveAttribute("data-pos", "14");
	await expect(page.getByTestId("credits-0")).toHaveText("1450 CR");
	await expect(page.getByTestId("token-0")).toHaveAttribute("data-mode", "docked");
	expect(errors).toEqual([]);
});

test("prefers-reduced-motion collapses choreography to instant settles", async ({ page }) => {
	const errors = trackErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await launch(page, 2);

	await takeTurn(page, [3, 4], { end: false }); // wormhole, instant beats

	await expect(page.getByTestId("token-0")).toHaveAttribute("data-pos", "21");
	await expect(page.getByTestId("token-0")).toHaveAttribute("data-mode", "docked");
	expect(errors).toEqual([]);
});
