import { expect, type Page, test } from "@playwright/test";

function watchErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	return errors;
}

async function startGame(page: Page, search = "?rolls=1,1"): Promise<string[]> {
	const errors = watchErrors(page);
	await page.goto(`/${search}`);
	await page.getByTestId("start-match").click();
	await expect(page.getByTestId("board")).toBeVisible();
	return errors;
}

test("all 28 board tiles open a read-only inspector without advancing the turn", async ({
	page,
}) => {
	const errors = await startGame(page);
	for (let index = 0; index < 28; index += 1) {
		await page.locator(".board-tile").nth(index).click();
		const inspector = page.getByTestId("property-inspector");
		await expect(inspector).toBeVisible();
		await expect(inspector).toHaveAttribute("data-space", String(index));
		await expect(inspector).toContainText("Read-only inspector");
		if (index === 1 || index === 3) await expect(inspector).toContainText("Full rent table");
		if (index === 0 || index === 7 || index === 14)
			await expect(inspector).toContainText("Space mechanic");
		await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "awaiting-roll");
		await page.keyboard.press("Escape");
		await expect(inspector).not.toBeVisible();
	}
	expect(errors).toEqual([]);
});

test("Property Inspector shows canonical rent and upgrade details", async ({ page }) => {
	const errors = await startGame(page);
	await page.locator(".board-tile").nth(1).click();
	const inspector = page.getByTestId("property-inspector");
	await expect(inspector).toContainText("Mercury");
	await expect(inspector).toContainText("Unowned");
	await expect(inspector).toContainText("30 CR");
	await expect(inspector).toContainText("Base rent");
	await expect(inspector).toContainText("Escalated");
	await expect(inspector).toContainText("Deep Space Escalation");
	const close = inspector.getByRole("button", { name: "Close" });
	await expect
		.poll(async () => {
			const box = await close.boundingBox();
			return box ? Math.min(box.width, box.height) : 0;
		})
		.toBeGreaterThanOrEqual(44);
	expect(errors).toEqual([]);
});

test("Property Inspector applies the pair System Bonus to escalated rent rows", async ({
	page,
}) => {
	const errors = await startGame(page, "?scenario=starbase&rolls=1,1");
	await page.locator(".board-tile").nth(1).click();
	const inspector = page.getByTestId("property-inspector");
	const rows = inspector.locator("tbody tr");
	await expect(rows.nth(0).locator("td").nth(1)).toHaveText("8 CR");
	await expect(rows.nth(3).locator("td").nth(1)).toHaveText("32 CR");
	await expect(inspector.locator(".inspector-summary")).toContainText("32 CR");
	expect(errors).toEqual([]);
});

test("inspection stacks over a mandatory action dialog without changing it", async ({ page }) => {
	const errors = await startGame(page);
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("purchase-dialog")).toBeVisible();
	await page.getByTestId("inspect-tiles").click();
	const inspector = page.getByTestId("property-inspector");
	await expect(inspector).toBeVisible();
	await page.getByTestId("inspector-tile-27").click();
	await expect(inspector).toHaveAttribute("data-space", "27");
	await expect(inspector).toContainText("The Moon");
	await expect(page.getByTestId("purchase-dialog")).toBeVisible();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "purchase");
	await page.keyboard.press("Escape");
	await expect(inspector).not.toBeVisible();
	await expect(page.getByTestId("purchase-dialog")).toBeVisible();
	await page.getByTestId("pass-purchase").click();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "auction");
	await page.getByTestId("auction-drop").click();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "awaiting-end");
	expect(errors).toEqual([]);
});
