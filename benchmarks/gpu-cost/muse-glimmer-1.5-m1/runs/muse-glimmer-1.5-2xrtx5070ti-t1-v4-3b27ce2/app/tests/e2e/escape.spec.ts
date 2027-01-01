import { expect, type Page, test } from "@playwright/test";

// Full motion (no reducedMotion): Escape must cancel the in-flight
// choreography, snap the token to the settled engine position, and leave
// the deck usable for the next roll.
async function launch(page: Page, queue: number[]) {
	await page.addInitScript((q: number[]) => {
		window.__xspaceDiceQueue = [...q];
	}, queue);
	await page.goto("/");
	await expect(page.getByRole("button", { name: "LAUNCH MISSION" })).toBeVisible();
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.getByRole("button", { name: "ROLL DICE" })).toBeVisible();
}

test("Escape interrupts ship flight, snaps to settled position, next roll is clean", async ({
	page,
}) => {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});

	// First roll: 12 steps (long flight). Second roll: 2 steps.
	await launch(page, [6, 6, 1, 1]);
	const token = page.locator('[data-player="0"]');

	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await page.keyboard.press("Escape");
	// A 12-step flight takes >2s uncancelled; the snap must land well before that.
	await expect(token).toHaveAttribute("data-position", "12", { timeout: 900 });
	await expect(page.getByRole("button", { name: "ROLL DICE" })).toBeEnabled();

	// A second roll must not race the stale first loop.
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await expect(token).toHaveAttribute("data-position", "14");
	expect(errors).toEqual([]);
});
