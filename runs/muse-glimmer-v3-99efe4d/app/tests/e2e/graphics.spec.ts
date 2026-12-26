import { expect, type Page, test } from "@playwright/test";

const GRAPHICS_KEY = "x-space:graphics:v1";

async function collectErrors(page: Page): Promise<string[]> {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

/** Seed the persisted graphics preference before any app script runs. */
async function seedGraphics(page: Page, mode: "classic" | "enhanced") {
	await page.addInitScript(([key, value]) => window.localStorage.setItem(key, value), [
		GRAPHICS_KEY,
		mode,
	] as const);
}

async function launch(page: Page, dice: string, cards?: string) {
	await page.goto(`/?dice=${dice}${cards ? `&cards=${cards}` : ""}`);
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/i })).toBeVisible();
	await page.getByRole("button", { name: "2", exact: true }).click();
	await page.getByRole("button", { name: /Launch Match/i }).click();
	await expect(page.getByRole("button", { name: /Roll Dice/i })).toBeVisible();
}

function ship(page: Page, id: number) {
	return page.locator(`span[data-player="${id}"]`);
}

async function expectShipAt(page: Page, id: number, space: number) {
	await expect(ship(page, id)).toHaveAttribute("data-space", String(space), { timeout: 5000 });
}

async function roll(page: Page) {
	await page.getByRole("button", { name: /Roll Dice/i }).click();
	await resolveOffer(page);
}

async function endTurn(page: Page) {
	await page.getByRole("button", { name: /End Turn/i }).click();
}

async function setGraphics(page: Page, label: "Classic HUD" | "Enhanced Visuals") {
	await page.getByRole("button", { name: label }).click();
}

async function resolveOffer(page: Page) {
	await page.waitForFunction(
		() => {
			const open = document.querySelector('[role="dialog"][data-state="open"]');
			const dismiss = open
				? [...open.querySelectorAll("button")].find((b) =>
						["Pass (Auction)", "Skip", "Got it"].includes(b.textContent?.trim() ?? ""),
					)
				: undefined;
			const end = [...document.querySelectorAll("button")].find((b) =>
				b.textContent?.includes("End Turn"),
			);
			return !!dismiss || (end !== undefined && !end.hasAttribute("disabled"));
		},
		null,
		{ timeout: 5000 },
	);
	let passed = false;
	for (const label of ["Pass (Auction)", "Skip", "Got it"]) {
		const btn = page
			.locator('[role="dialog"][data-state="open"]')
			.getByRole("button", { name: label, exact: true });
		if (await btn.isVisible()) {
			passed = label === "Pass (Auction)";
			await btn.click();
			break;
		}
	}
	// Passing opens an Orbital Auction; drop out until it closes.
	if (passed) {
		const drop = page
			.locator('[role="dialog"][data-state="open"]')
			.locator('[data-testid="auction-drop"]');
		await expect(drop).toBeVisible();
		for (let attempt = 0; attempt < 4; attempt++) {
			if ((await page.locator('[role="dialog"][data-state="open"]').count()) === 0) break;
			await expect(drop).toBeVisible();
			await drop.click();
		}
	}
	await expect(page.locator('[role="dialog"][data-state="open"]')).toHaveCount(0);
}

const backdrop = (page: Page) => page.locator('[data-testid="space-backdrop"]');
const modeControl = (page: Page) => page.locator('[data-testid="graphics-mode"]');

test("stored Enhanced preference mounts the animated backdrop", async ({ page }) => {
	const errors = await collectErrors(page);
	await seedGraphics(page, "enhanced");
	await launch(page, "3,2");
	await expect(modeControl(page)).toHaveAttribute("data-mode", "enhanced");
	await expect(backdrop(page).locator("canvas")).toBeVisible();
	await expectShipAt(page, 0, 0);
	expect(errors).toEqual([]);
});

test("stored Classic preference keeps the plain HUD", async ({ page }) => {
	const errors = await collectErrors(page);
	await seedGraphics(page, "classic");
	await launch(page, "3,2");
	await expect(modeControl(page)).toHaveAttribute("data-mode", "classic");
	await expect(backdrop(page)).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("mid-game toggle preserves ship position and credits", async ({ page }) => {
	const errors = await collectErrors(page);
	await seedGraphics(page, "enhanced");
	await launch(page, "3,2");
	await roll(page);
	await expectShipAt(page, 0, 5);
	await expect(page.getByText(/Nova · ¢1500 · #5/)).toBeVisible();

	await setGraphics(page, "Classic HUD");
	await expect(modeControl(page)).toHaveAttribute("data-mode", "classic");
	await expect(backdrop(page)).toHaveCount(0);
	await expectShipAt(page, 0, 5);
	await expect(page.getByText(/Nova · ¢1500 · #5/)).toBeVisible();

	await setGraphics(page, "Enhanced Visuals");
	await expect(modeControl(page)).toHaveAttribute("data-mode", "enhanced");
	await expect(backdrop(page).locator("canvas")).toBeVisible();
	await expectShipAt(page, 0, 5);

	const stored = await page.evaluate((key) => window.localStorage.getItem(key), GRAPHICS_KEY);
	expect(stored).toBe("enhanced");
	expect(errors).toEqual([]);
});

test("toggling mid-animation does not cancel the stepping", async ({ page }) => {
	const errors = await collectErrors(page);
	await seedGraphics(page, "enhanced");
	await page.goto("/?dice=3,4&anim-ms=400");
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/i })).toBeVisible();
	await page.getByRole("button", { name: "2", exact: true }).click();
	await page.getByRole("button", { name: /Launch Match/i }).click();
	await page.getByRole("button", { name: /Roll Dice/i }).click();
	await setGraphics(page, "Classic HUD");
	await expect(backdrop(page)).toHaveCount(0);
	await expectShipAt(page, 0, 21);
	await expect(page.getByText(/Warped 7 → 21/)).toBeVisible();
	expect(errors).toEqual([]);
});

test("repeated toggling mounts and unmounts cleanly", async ({ page }) => {
	const errors = await collectErrors(page);
	await seedGraphics(page, "classic");
	await launch(page, "3,2");
	for (const label of [
		"Enhanced Visuals",
		"Classic HUD",
		"Enhanced Visuals",
		"Classic HUD",
	] as const) {
		await setGraphics(page, label);
		if (label === "Enhanced Visuals") {
			await expect(backdrop(page).locator("canvas")).toBeVisible();
		} else {
			await expect(backdrop(page)).toHaveCount(0);
		}
	}
	await expectShipAt(page, 0, 0);
	expect(errors).toEqual([]);
});

test("prefers-reduced-motion forces Classic HUD and disables the toggle", async ({ page }) => {
	const errors = await collectErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await seedGraphics(page, "enhanced");
	await launch(page, "3,2");
	await expect(modeControl(page)).toHaveAttribute("data-mode", "classic");
	await expect(backdrop(page)).toHaveCount(0);
	await expect(page.getByRole("button", { name: "Enhanced Visuals" })).toBeDisabled();
	await expect(page.getByRole("button", { name: "Classic HUD" })).toBeDisabled();

	await roll(page);
	await expectShipAt(page, 0, 5);
	await expect(backdrop(page)).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("wormhole warp flashes both endpoints in Enhanced Visuals", async ({ page }) => {
	const errors = await collectErrors(page);
	await seedGraphics(page, "enhanced");
	await launch(page, "3,4");
	await roll(page);
	await expectShipAt(page, 0, 21);
	await expect(page.locator('[data-testid="warp-flash"][data-space="7"]')).toBeVisible();
	await expect(page.locator('[data-testid="warp-flash"][data-space="21"]')).toBeVisible();
	expect(errors).toEqual([]);
});

test("wrap-around through Earth shows the +200 CR flyby badge", async ({ page }) => {
	const errors = await collectErrors(page);
	await seedGraphics(page, "enhanced");
	await launch(page, "6,6;1,1;6,6;1,1;1,1;1,1;1,3", "anomaly:plasma-bloom");
	await roll(page);
	await expectShipAt(page, 0, 12);
	await endTurn(page);
	await roll(page);
	await expectShipAt(page, 1, 2);
	await endTurn(page);
	await roll(page);
	await expectShipAt(page, 0, 24);
	await endTurn(page);
	await roll(page);
	await expectShipAt(page, 1, 4);
	await endTurn(page);
	await roll(page);
	await expectShipAt(page, 0, 26);
	await endTurn(page);
	await roll(page);
	await expectShipAt(page, 1, 6);
	await endTurn(page);
	await roll(page);
	await expectShipAt(page, 0, 2);
	await expect(page.locator('[data-testid="earth-flyby-badge"]')).toBeVisible();
	await expect(page.locator('[data-testid="earth-flyby-badge"]')).toContainText("+200 CR");
	expect(errors).toEqual([]);
});

test("black hole vortex appears while trapped and vanishes in Classic", async ({ page }) => {
	const errors = await collectErrors(page);
	await seedGraphics(page, "enhanced");
	await launch(page, "6,6;1,1;1,1");
	await roll(page);
	await expectShipAt(page, 0, 12);
	await endTurn(page);
	await roll(page);
	await expectShipAt(page, 1, 2);
	await endTurn(page);
	await roll(page);
	await expectShipAt(page, 0, 14);
	await expect(page.locator('[data-testid="black-hole-vortex"]')).toBeVisible();

	await setGraphics(page, "Classic HUD");
	await expect(page.locator('[data-testid="black-hole-vortex"]')).toHaveCount(0);
	await expectShipAt(page, 0, 14);
	expect(errors).toEqual([]);
});
