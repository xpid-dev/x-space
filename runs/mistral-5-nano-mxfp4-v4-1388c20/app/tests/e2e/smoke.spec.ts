import { expect, test } from "@playwright/test";

test("app shell renders without console or page errors", async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});

	await page.goto("/?scenario=rent&rolls=1,1");
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await page.getByTestId("start-match").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await page.getByTestId("roll-dice").click();
	await expect(page.getByText("Awaiting end turn", { exact: true })).toBeVisible();
	const token = page.locator('.ship-token[data-player="0"]');
	await expect(token).not.toHaveAttribute("data-space", "0");
	await expect(token).toHaveAttribute("data-moving", "false");
	expect(errors).toEqual([]);
});
