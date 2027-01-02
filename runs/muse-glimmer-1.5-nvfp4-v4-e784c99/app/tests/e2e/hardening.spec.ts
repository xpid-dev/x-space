import { expect, type Page, test } from "@playwright/test";

test.use({ reducedMotion: "reduce" });

async function trackErrors(page: Page): Promise<string[]> {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function startGame(page: Page, dice: string): Promise<string[]> {
	const errors = await trackErrors(page);
	await page.goto(`/?dice=${dice}`);
	await expect(page.getByRole("button", { name: "LAUNCH MISSION" })).toBeVisible();
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.locator("[data-animating]")).toHaveAttribute("data-animating", "false");
	return errors;
}

async function settle(page: Page): Promise<void> {
	await expect(page.locator("[data-animating]")).toHaveAttribute("data-animating", "false");
}

test("setup renders with no errors", async ({ page }) => {
	const errors = await trackErrors(page);
	await page.goto("/");
	await expect(page.getByRole("button", { name: "LAUNCH MISSION" })).toBeVisible();
	await expect(page.getByRole("button", { name: "FLIGHT MANUAL" })).toBeVisible();
	expect(errors).toEqual([]);
});

test("Escape does not dismiss a forced-open decision dialog", async ({ page }) => {
	const errors = await startGame(page, "1,1");
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await settle(page);
	await expect(page.getByTestId("buy-property")).toBeVisible();
	await page.keyboard.press("Escape");
	// Decision dialogs are forced-open: the buy decision still awaits input.
	await expect(page.getByTestId("buy-property")).toBeVisible();
	await expect(page.getByTestId("pass-property")).toBeVisible();
	await page.getByTestId("buy-property").click();
	await expect(page.getByRole("button", { name: "END TURN" })).toBeVisible();
	expect(errors).toEqual([]);
});

test("reduced motion settles the roll immediately and the game continues", async ({ page }) => {
	const errors = await startGame(page, "1,1,1,1");
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await settle(page);
	await page.getByTestId("buy-property").click();
	await page.getByRole("button", { name: "END TURN" }).click();
	await expect(page.getByRole("button", { name: "ROLL DICE" })).toBeVisible();
	expect(errors).toEqual([]);
});

test("Help round-trip leaves the board playable", async ({ page }) => {
	const errors = await startGame(page, "1,1");
	await page.getByRole("button", { name: "HELP" }).click();
	await expect(page.getByRole("button", { name: "BACK" })).toBeVisible();
	await page.getByRole("button", { name: "BACK" }).click();
	await expect(page.getByRole("button", { name: "ROLL DICE" })).toBeVisible();
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await settle(page);
	await expect(page.getByTestId("buy-property")).toBeVisible();
	expect(errors).toEqual([]);
});

test("tablet handoff header does not wrap mid-word", async ({ page }) => {
	const errors = await trackErrors(page);
	await page.setViewportSize({ width: 768, height: 1024 });
	await page.goto("/?dice=1,1");
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	const handoff = page.getByTestId("turn-handoff");
	await expect(handoff).toBeVisible();
	const overflow = await handoff.evaluate((el) => el.scrollWidth - el.clientWidth);
	expect(overflow).toBeLessThanOrEqual(0);
	await expect(handoff).toContainText("YOUR TURN");
	// The ship name must stay legible (not ellipsized to a couple of chars).
	const nameWidth = await handoff.evaluate((el) => {
		const title = el.querySelector("p") as HTMLElement;
		return (title.firstElementChild as HTMLElement).clientWidth;
	});
	expect(nameWidth).toBeGreaterThan(60);
	// No horizontal overflow anywhere on the page at tablet width.
	const pageOverflow = await page.evaluate(
		() => document.documentElement.scrollWidth - window.innerWidth,
	);
	expect(pageOverflow).toBeLessThanOrEqual(0);
	await page.getByTestId("handoff-dismiss").click();
	expect(errors).toEqual([]);
});
