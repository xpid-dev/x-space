import { expect, test } from "@playwright/test";

test("app shell renders without console or page errors", async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});

	await page.goto("/");
	await expect(page.locator("body")).toBeVisible();
	expect(errors).toEqual([]);
});

// Regression (QA-1): at 390x844 the "4 Players" button overflowed its
// Fleet Size row/card because whitespace-nowrap + px-6 buttons could not
// shrink below their content min-width. All three must stay inside the row.
test("fleet-size buttons fit inside their row at every viewport", async ({ page }) => {
	await page.goto("/");
	for (const count of [2, 3, 4]) {
		const withinRow = await page.getByTestId(`player-count-${count}`).evaluate((el) => {
			const button = el.getBoundingClientRect();
			const row = el.parentElement?.getBoundingClientRect();
			if (!row) return { leftDelta: -1, rightDelta: -1, height: 0 };
			return {
				leftDelta: button.left - row.left,
				rightDelta: row.right - button.right,
				height: button.height,
			};
		});
		expect(withinRow.leftDelta, `${count} Players left edge`).toBeGreaterThanOrEqual(-1);
		expect(withinRow.rightDelta, `${count} Players right edge`).toBeGreaterThanOrEqual(-1);
		expect(withinRow.height).toBeGreaterThanOrEqual(44);
	}
});
