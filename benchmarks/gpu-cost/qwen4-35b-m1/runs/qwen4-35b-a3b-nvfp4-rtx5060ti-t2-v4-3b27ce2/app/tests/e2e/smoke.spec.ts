import { expect, test } from "@playwright/test";

test("app opens on the Setup screen without console or page errors", async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});

	await page.goto("/");
	// The app opens on the Setup screen (2–4 players), not the board.
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await expect(page.getByRole("button", { name: "LAUNCH MISSION" })).toBeVisible();
	await expect(page.getByTestId("board-screen")).toHaveCount(0);
	expect(errors).toEqual([]);
});
