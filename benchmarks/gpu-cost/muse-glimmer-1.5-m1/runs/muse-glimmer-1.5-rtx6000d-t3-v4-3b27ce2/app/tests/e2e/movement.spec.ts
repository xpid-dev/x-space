import { expect, type Page, test } from "@playwright/test";

async function launch(page: Page, dice?: string) {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	await page.goto(dice ? `/?dice=${dice}` : "/");
	await expect(page.getByTestId("launch-mission")).toBeVisible();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("roll-dice")).toBeVisible();
	return errors;
}

const tokenAt = (page: Page, playerId: number, pos: number) =>
	page.locator(`.ship-token[data-player-id="${playerId}"][data-position="${pos}"]`);

async function takeTurn(page: Page, pos: number, playerId = 0) {
	await page.getByTestId("roll-dice").click();
	await expect(tokenAt(page, playerId, pos)).toBeVisible({ timeout: 5000 });
	await page.getByTestId("end-turn").click();
}

test("setup is first screen; wormhole alpha 7 -> 21", async ({ page }) => {
	const errors = await launch(page, "3,4");
	await page.getByTestId("roll-dice").click();
	await expect(tokenAt(page, 0, 21)).toBeVisible({ timeout: 5000 });
	expect(errors).toEqual([]);
});

test("wrap-around past Earth grants +200", async ({ page }) => {
	const errors = await launch(page, "6,6;1,1;6,6;1,1;2,2");
	await takeTurn(page, 12);
	await takeTurn(page, 2, 1);
	await takeTurn(page, 24);
	await takeTurn(page, 4, 1);
	await page.getByTestId("roll-dice").click();
	await expect(tokenAt(page, 0, 0)).toBeVisible({ timeout: 5000 });
	await expect(page.locator("text=1,700 CR").first()).toBeVisible();
	expect(errors).toEqual([]);
});

test("wormhole beta 21 -> 7 with Earth grant", async ({ page }) => {
	const errors = await launch(page, "6,6;1,1;3,6");
	await takeTurn(page, 12);
	await takeTurn(page, 2, 1);
	await page.getByTestId("roll-dice").click();
	await expect(tokenAt(page, 0, 7)).toBeVisible({ timeout: 5000 });
	await expect(page.locator("text=1,700 CR").first()).toBeVisible();
	expect(errors).toEqual([]);
});

test("black hole trap then doubles escape", async ({ page }) => {
	const errors = await launch(page, "5,6;1,1;1,2;1,2;3,3");
	await takeTurn(page, 11);
	await takeTurn(page, 2, 1);
	await takeTurn(page, 14); // captured
	await takeTurn(page, 5, 1);
	await page.getByTestId("roll-dice").click();
	await expect(tokenAt(page, 0, 20)).toBeVisible({ timeout: 5000 });
	expect(errors).toEqual([]);
});

test("black hole paid escape deducts 50 and allows a roll", async ({ page }) => {
	const errors = await launch(page, "5,6;1,1;1,2;1,2;1,1");
	await takeTurn(page, 11);
	await takeTurn(page, 2, 1);
	await takeTurn(page, 14);
	await takeTurn(page, 5, 1);
	await page.getByTestId("pay-escape").click();
	await expect(page.locator("text=1,450 CR").first()).toBeVisible();
	await page.getByTestId("roll-dice").click();
	await expect(tokenAt(page, 0, 16)).toBeVisible({ timeout: 5000 });
	expect(errors).toEqual([]);
});

test("mobile tiles keep full names/readouts unclipped; ship token hops in 3D", async ({ page }) => {
	const errors = await launch(page);
	// No tile name/readout may scroll beyond its box (QA-1: WARP +14 clipped).
	const clipped = await page.evaluate(() =>
		[...document.querySelectorAll(".name, .readout")]
			.filter((el) => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)
			.map((el) => el.textContent),
	);
	expect(clipped).toEqual([]);
	await expect(page.locator(".tile", { hasText: "Subspace Transmission" }).first()).toBeVisible();
	await expect(page.locator(".tile", { hasText: "Orbital Gateway" })).toBeVisible();
	await expect(page.locator(".tile", { hasText: "WARP +14" })).toHaveCount(2);
	// REV-2: tokens play the Z-lift/banking hop animation on mount.
	const animation = await page
		.locator(".ship-token")
		.first()
		.evaluate((el) => getComputedStyle(el).animationName);
	// Svelte scopes keyframe names; match the unscoped suffix.
	expect(animation.endsWith("ship-hop")).toBe(true);
	expect(errors).toEqual([]);
});

test("reduced motion settles instantly", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	const errors = await launch(page, "3,4");
	await page.getByTestId("roll-dice").click();
	await expect(tokenAt(page, 0, 21)).toBeVisible({ timeout: 2000 });
	expect(errors).toEqual([]);
});
