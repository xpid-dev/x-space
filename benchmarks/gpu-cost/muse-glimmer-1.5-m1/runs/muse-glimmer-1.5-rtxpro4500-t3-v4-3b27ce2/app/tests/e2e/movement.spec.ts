import { expect, type Page, test } from "@playwright/test";

function trackErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function queueDice(page: Page, dice: [number, number][]): Promise<void> {
	await page.evaluate((rolls) => {
		const hook = (
			window as unknown as { __xspace?: { queueDice: (d: [number, number][]) => void } }
		).__xspace;
		hook?.queueDice(rolls);
	}, dice);
}

async function launch(page: Page, players = 2): Promise<void> {
	await page.goto("/");
	await expect(page.getByText("LAUNCH MISSION")).toBeVisible();
	if (players !== 2) await page.getByRole("button", { name: `${players} PLAYERS` }).click();
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.getByTestId("roll-dice")).toBeVisible();
}

function token(page: Page, player: number) {
	return page.locator(
		`[data-testid="ship-token"][data-player="${player}"][data-board-token="true"]`,
	);
}

async function rollAndSettle(
	page: Page,
	dice: [number, number],
	player: number,
	expectedSpace: number,
): Promise<void> {
	await queueDice(page, [dice]);
	await page.getByTestId("roll-dice").click();
	await expect(token(page, player)).toHaveAttribute("data-space", String(expectedSpace));
}

test.describe("movement (reduced motion: instant settle)", () => {
	test.use({ reducedMotion: "reduce" });

	test("plain move, end-turn rotation, and wrap-around with Earth payout", async ({ page }) => {
		const errors = trackErrors(page);
		await launch(page);

		await rollAndSettle(page, [2, 3], 0, 5);
		await page.getByTestId("end-turn").click();
		await rollAndSettle(page, [1, 1], 1, 2);

		// Drive player 0 to 26, then wrap to 1.
		await page.getByTestId("end-turn").click();
		await rollAndSettle(page, [6, 6], 0, 17);
		await page.getByTestId("end-turn").click();
		await rollAndSettle(page, [1, 1], 1, 4);
		await page.getByTestId("end-turn").click();
		await rollAndSettle(page, [6, 3], 0, 26);
		await page.getByTestId("end-turn").click();
		await rollAndSettle(page, [1, 1], 1, 6);
		await page.getByTestId("end-turn").click();
		await rollAndSettle(page, [1, 2], 0, 1);
		await expect(page.locator(".active-row .credits")).toContainText("1,700");

		expect(errors).toEqual([]);
	});

	test("wormhole Alpha warps 7 -> 21 without payout", async ({ page }) => {
		const errors = trackErrors(page);
		await launch(page);
		await rollAndSettle(page, [3, 4], 0, 21);
		await expect(page.locator(".active-row .credits")).toContainText("1,500");
		expect(errors).toEqual([]);
	});

	test("wormhole Beta via direct landing pays Earth once", async ({ page }) => {
		const errors = trackErrors(page);
		await launch(page);
		await rollAndSettle(page, [6, 6], 0, 12);
		await page.getByTestId("end-turn").click();
		await rollAndSettle(page, [1, 1], 1, 2);
		await page.getByTestId("end-turn").click();
		await rollAndSettle(page, [4, 5], 0, 7); // 12+9=21 -> warp to 7
		await expect(page.locator(".active-row .credits")).toContainText("1,700");
		expect(errors).toEqual([]);
	});

	test("black hole trap, failed roll, and doubles escape", async ({ page }) => {
		const errors = trackErrors(page);
		await launch(page);
		await rollAndSettle(page, [6, 6], 0, 12);
		await page.getByTestId("end-turn").click();
		await rollAndSettle(page, [1, 1], 1, 2);
		await page.getByTestId("end-turn").click();
		await rollAndSettle(page, [1, 1], 0, 14); // trapped
		await page.getByTestId("end-turn").click();
		await rollAndSettle(page, [1, 1], 1, 4);
		await page.getByTestId("end-turn").click();
		// Trapped: non-doubles stays at 14.
		await rollAndSettle(page, [2, 3], 0, 14);
		await page.getByTestId("end-turn").click();
		await rollAndSettle(page, [1, 1], 1, 6);
		await page.getByTestId("end-turn").click();
		// Doubles escapes and moves by the total.
		await rollAndSettle(page, [3, 3], 0, 20);
		expect(errors).toEqual([]);
	});

	test("paid fuel escape frees the ship without moving", async ({ page }) => {
		const errors = trackErrors(page);
		await launch(page);
		await rollAndSettle(page, [6, 6], 0, 12);
		await page.getByTestId("end-turn").click();
		await rollAndSettle(page, [1, 1], 1, 2);
		await page.getByTestId("end-turn").click();
		await rollAndSettle(page, [1, 1], 0, 14);
		await page.getByTestId("end-turn").click();
		await rollAndSettle(page, [1, 1], 1, 4);
		await page.getByTestId("end-turn").click();
		await expect(page.getByTestId("pay-fuel")).toBeVisible();
		await page.getByTestId("pay-fuel").click();
		await expect(page.getByTestId("pay-fuel")).toBeHidden();
		await expect(page.locator(".active-row .credits")).toContainText("1,450");
		await rollAndSettle(page, [1, 2], 0, 17);
		expect(errors).toEqual([]);
	});
});

test("normal motion: 3D dice cube tumbles and ship settles at readable pace", async ({ page }) => {
	const errors = trackErrors(page);
	await launch(page);
	const cube = page.locator('[data-testid="dice-cube"]').first();
	await expect(cube).toBeVisible();
	const transformStyle = await cube.evaluate((el) => getComputedStyle(el).transformStyle);
	expect(transformStyle).toBe("preserve-3d");

	await queueDice(page, [[2, 2]]);
	await page.getByTestId("roll-dice").click();
	await expect(token(page, 0)).toHaveAttribute("data-space", "4", { timeout: 5000 });
	expect(errors).toEqual([]);
});
