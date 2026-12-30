import { expect, test } from "@playwright/test";

/** Attaches console/pageerror capture; returns the collected error list. */
function trackErrors(page: import("@playwright/test").Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

test("app shell renders without console or page errors", async ({ page }) => {
	const errors = trackErrors(page);

	await page.goto("/");
	await expect(page.locator("body")).toBeVisible();
	expect(errors).toEqual([]);
});

// Regression (M1 round 1, REV-1/QA-1/QA-2): NEW GAME must abort the match and
// return to Setup without throwing (the handler used to be bound as a bare
// method reference, losing `this`), and must stay tappable at >=44px on mobile.
test("NEW GAME aborts the match back to Setup with a touch-friendly target", async ({ page }) => {
	const errors = trackErrors(page);

	await page.goto("/");
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();

	const newGame = page.getByTestId("new-game");
	const box = await newGame.boundingBox();
	expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
	expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);

	await newGame.click();
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await expect(page.getByTestId("board")).toBeHidden();
	expect(errors).toEqual([]);
});
