import { expect, type Page, test } from "@playwright/test";

async function watchErrors(page: Page): Promise<string[]> {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launch(page: Page, dice: string) {
	await page.goto(`/?dice=${dice}`);
	await expect(page.getByText("Mission Briefing")).toBeVisible();
	await page.getByRole("button", { name: "Launch Mission" }).click();
	await expect(page.getByRole("button", { name: "Roll Dice" })).toBeVisible();
}

function token(page: Page, id: number) {
	return page.locator(`[data-player-id="${id}"]`);
}

async function rollAndEnd(page: Page) {
	await page.getByRole("button", { name: "Roll Dice" }).click();
	await page.getByRole("button", { name: "End Turn" }).click();
}

test.describe("movement (reduced motion)", () => {
	test.beforeEach(async ({ page }) => {
		await page.emulateMedia({ reducedMotion: "reduce" });
	});

	test("setup is first screen and wormhole Alpha warps 7 → 21", async ({ page }) => {
		const errors = await watchErrors(page);
		await launch(page, "3,4");
		await page.getByRole("button", { name: "Roll Dice" }).click();
		await expect(token(page, 0)).toHaveAttribute("data-position", "21");
		await expect(token(page, 0)).toHaveAttribute("data-settled", "true");
		expect(errors).toEqual([]);
	});

	test("wrap-around 26 → 2", async ({ page }) => {
		const errors = await watchErrors(page);
		// p0: 6,6 → 12; 6,6 → 24; 2,1 → 27; 1,2 → 2 (wrap). p1: 1,1 each round.
		await launch(page, "6,6;1,1;6,6;1,1;2,1;1,1;1,2");
		await rollAndEnd(page); // p0 → 12
		await rollAndEnd(page); // p1 → 2
		await rollAndEnd(page); // p0 → 24
		await rollAndEnd(page); // p1 → 4
		await rollAndEnd(page); // p0 → 27
		await rollAndEnd(page); // p1 → 6
		await page.getByRole("button", { name: "Roll Dice" }).click();
		await expect(token(page, 0)).toHaveAttribute("data-position", "2");
		await expect(token(page, 0)).toHaveAttribute("data-settled", "true");
		expect(errors).toEqual([]);
	});

	test("wormhole Beta warps 21 → 7 with Earth grant", async ({ page }) => {
		const errors = await watchErrors(page);
		// p0: 6,6 → 12; 6,3 → 21 → warp 7. p1: 1,1.
		await launch(page, "6,6;1,1;6,3");
		await rollAndEnd(page);
		await rollAndEnd(page);
		await page.getByRole("button", { name: "Roll Dice" }).click();
		await expect(token(page, 0)).toHaveAttribute("data-position", "7");
		await expect(token(page, 0)).toHaveAttribute("data-settled", "true");
		expect(errors).toEqual([]);
	});

	test("Black Hole traps, non-doubles stay, doubles escape and move", async ({ page }) => {
		const errors = await watchErrors(page);
		// p0: 6,6 → 12; 1,1 → 14 trapped. p1: 1,1. p0: 1,2 stays. p1: 1,1. p0: 2,2 escapes → 18.
		await launch(page, "6,6;1,1;1,1;1,1;1,2;1,1;2,2");
		await rollAndEnd(page); // p0 → 12
		await rollAndEnd(page); // p1 → 2
		await page.getByRole("button", { name: "Roll Dice" }).click();
		await expect(token(page, 0)).toHaveAttribute("data-in-black-hole", "true");
		await page.getByRole("button", { name: "End Turn" }).click();
		await rollAndEnd(page); // p1 → 4
		await page.getByRole("button", { name: "Roll Dice" }).click();
		await expect(token(page, 0)).toHaveAttribute("data-position", "14");
		await expect(token(page, 0)).toHaveAttribute("data-in-black-hole", "true");
		await page.getByRole("button", { name: "End Turn" }).click();
		await rollAndEnd(page); // p1 → 6
		await page.getByRole("button", { name: "Roll Dice" }).click();
		await expect(token(page, 0)).toHaveAttribute("data-position", "18");
		await expect(token(page, 0)).toHaveAttribute("data-in-black-hole", "false");
		expect(errors).toEqual([]);
	});

	test("paid Black Hole escape frees in place before rolling", async ({ page }) => {
		const errors = await watchErrors(page);
		// p0: 6,6 → 12; 1,1 → trapped. p1: 1,1. Then pay, then roll 1,2 → 17.
		await launch(page, "6,6;1,1;1,1;1,1;1,2");
		await rollAndEnd(page);
		await rollAndEnd(page);
		await page.getByRole("button", { name: "Roll Dice" }).click();
		await expect(token(page, 0)).toHaveAttribute("data-in-black-hole", "true");
		await page.getByRole("button", { name: "End Turn" }).click();
		await rollAndEnd(page); // p1 → 4
		await page.getByRole("button", { name: "Pay 50 CR to Escape" }).click();
		await expect(token(page, 0)).toHaveAttribute("data-in-black-hole", "false");
		await page.getByRole("button", { name: "Roll Dice" }).click();
		await expect(token(page, 0)).toHaveAttribute("data-position", "17");
		expect(errors).toEqual([]);
	});
});

test("normal motion: roll settles within the assertion ceiling", async ({ page }) => {
	const errors = await watchErrors(page);
	await launch(page, "2,3");
	await page.getByRole("button", { name: "Roll Dice" }).click();
	await expect(token(page, 0)).toHaveAttribute("data-position", "5");
	await expect(token(page, 0)).toHaveAttribute("data-settled", "true");
	expect(errors).toEqual([]);
});
