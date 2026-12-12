import { expect, type Page, test } from "@playwright/test";

/**
 * Milestone 4 — mute toggle + zero-asset Web Audio SFX.
 *
 * The toggle persists across reloads; playback is a no-op in headless
 * Chromium but must never error or crash the page.
 */

test.beforeEach(async ({ page }) => {
	// Every test starts from a clean store (once per fresh context).
	await page.addInitScript(() => {
		try {
			if (!sessionStorage.getItem("__mc4-cleared")) {
				sessionStorage.setItem("__mc4-cleared", "1");
				localStorage.clear();
			}
		} catch {}
	});
});

const collectErrors = (page: Page) => {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
};

test("mute toggle persists across reloads and presses correctly", async ({ page }) => {
	const errors = collectErrors(page);
	await page.goto("/");

	const toggle = page.getByTestId("mute-toggle");
	await expect(toggle).toBeVisible();
	await expect(toggle).toHaveAttribute("aria-pressed", "false");

	// Mute it — aria state flips and the flag persists in localStorage.
	await toggle.click();
	await expect(toggle).toHaveAttribute("aria-pressed", "true");
	const flag = await page.evaluate(() => localStorage.getItem("space-monopoly-muted"));
	expect(flag).toBe("1");

	// Survives reload.
	await page.reload();
	await expect(page.getByTestId("mute-toggle")).toHaveAttribute("aria-pressed", "true");

	// Unmute it — flag is removed.
	await page.getByTestId("mute-toggle").click();
	await expect(page.getByTestId("mute-toggle")).toHaveAttribute("aria-pressed", "false");
	const flagAfter = await page.evaluate(() => localStorage.getItem("space-monopoly-muted"));
	expect(flagAfter).toBeNull();

	expect(errors).toEqual([]);
});

test("game actions never crash the page (SFX + transitions)", async ({ page }) => {
	const errors = collectErrors(page);
	await page.goto("/");

	await page.getByTestId("roll-dice-button").click();
	// Resolve any pending interaction by passing.
	const pass = page
		.getByTestId("pass-property-button")
		.or(page.getByTestId("skip-upgrade-button"))
		.or(page.getByTestId("pass-takeover-button"));
	if (
		await pass
			.first()
			.isVisible()
			.catch(() => false)
	) {
		await pass.first().click();
	}
	const cardContinue = page.getByTestId("card-continue-button");
	if (await cardContinue.isVisible().catch(() => false)) {
		await cardContinue.click();
	}

	await page.getByTestId("end-turn-button").click();

	expect(errors).toEqual([]);
});
