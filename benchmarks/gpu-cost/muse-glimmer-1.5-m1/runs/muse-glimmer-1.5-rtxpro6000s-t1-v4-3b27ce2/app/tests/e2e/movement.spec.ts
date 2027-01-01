import { expect, type Page, test } from "@playwright/test";

async function trackErrors(page: Page): Promise<string[]> {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launch(page: Page, seed: number, players = 2) {
	await page.goto(`/?seed=${seed}`);
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await page.getByTestId(`player-count-${players}`).click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("tile-0")).toBeVisible();
	await expect(page.getByTestId("tile-27")).toBeVisible();
}

/** One settled roll: wait for choreography to finish, then end the turn. */
async function playTurn(page: Page) {
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("board")).toHaveAttribute("data-animating", "false");
	await page.getByTestId("end-turn").click();
}

test("setup is the first screen and a seeded roll warps via Wormhole Alpha", async ({ page }) => {
	const errors = await trackErrors(page);
	await launch(page, 42);
	// Seed 42 first roll is 4 + 3 = 7: dice landing on Alpha warps to 21, no Earth payout.
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("board")).toHaveAttribute("data-animating", "false");
	await expect(page.getByTestId("ship-0")).toHaveAttribute("data-position", "21");
	await expect(page.getByTestId("active-credits")).toHaveText("1,500 CR");
	await expect(page.getByTestId("dispatch-log")).toContainText("Wormhole Alpha");
	// Settled token lives inside its tile's docking bay.
	await expect(page.getByTestId("tile-21").locator('[data-testid="ship-0"]')).toBeVisible();
	expect(errors).toEqual([]);
});

test("ships loop the ring, collect Earth grants, and never settle on a wormhole", async ({
	page,
}) => {
	const errors = await trackErrors(page);
	await launch(page, 1);
	// Seed 1 first Earth flyby happens on turn 8; play at most 12 settled turns.
	let sawGrant = false;
	for (let turn = 0; turn < 12 && !sawGrant; turn++) {
		await playTurn(page);
		const log = (await page.getByTestId("dispatch-log").textContent()) ?? "";
		if (log.includes("Earth Flyby")) sawGrant = true;
		for (const id of [0, 1]) {
			const pos = Number(await page.getByTestId(`ship-${id}`).getAttribute("data-position"));
			expect([7, 21]).not.toContain(pos);
		}
	}
	expect(sawGrant).toBe(true);
	expect(errors).toEqual([]);
});

test("Black Hole traps a ship and thruster fuel frees it without moving", async ({ page }) => {
	const errors = await trackErrors(page);
	await launch(page, 5);
	// Seed 5 traps player 1 on turn 4 (6 + 8 = 14).
	let trapped = false;
	for (let turn = 0; turn < 8 && !trapped; turn++) {
		await page.getByTestId("roll-dice").click();
		await expect(page.getByTestId("board")).toHaveAttribute("data-animating", "false");
		const ship = page.getByTestId("ship-1");
		if ((await ship.getAttribute("data-trapped")) === "true") {
			trapped = true;
			await expect(ship).toHaveAttribute("data-position", "14");
			break;
		}
		await page.getByTestId("end-turn").click();
	}
	expect(trapped).toBe(true);
	// The trapped commander pays fuel at the start of their next turn (pay-then-roll):
	// let player 0 complete a turn first.
	await page.getByTestId("end-turn").click();
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("board")).toHaveAttribute("data-animating", "false");
	await page.getByTestId("end-turn").click();
	await expect(page.getByTestId("pay-fuel")).toBeVisible();
	await page.getByTestId("pay-fuel").click();
	await expect(page.getByTestId("ship-1")).toHaveAttribute("data-trapped", "false");
	await expect(page.getByTestId("ship-1")).toHaveAttribute("data-position", "14");
	await expect(page.getByTestId("active-credits")).toHaveText("1,450 CR");
	await expect(page.getByTestId("roll-dice")).toBeEnabled();
	expect(errors).toEqual([]);
});

test("reduced motion settles instantly", async ({ page }) => {
	const errors = await trackErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await launch(page, 42);
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("ship-0")).toHaveAttribute("data-position", "21");
	await expect(page.getByTestId("board")).toHaveAttribute("data-animating", "false");
	expect(errors).toEqual([]);
});

test("board fills the viewport with zero horizontal overflow", async ({ page }) => {
	await launch(page, 42, 4);
	await expect(page.getByTestId("ship-3")).toBeVisible();
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
	);
	expect(overflow).toBeLessThanOrEqual(0);
});
