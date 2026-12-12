import { expect, type Page, test } from "@playwright/test";

/**
 * Deterministic board scenarios. The dice come from `scriptRng` (one scripted
 * face per die, cycled), injected through `sessionStorage`, so every roll in
 * every scenario below replays identically on any machine.
 */

/** Hands the page a scripted dice script: `{ script: [die faces…] }`. */
async function withScript(page: Page, script: readonly number[]): Promise<void> {
	await page.addInitScript((value: string) => {
		window.sessionStorage.setItem("space-monopoly:session", value);
	}, JSON.stringify({ script }));
}

const action = (page: Page, name: "roll" | "end-turn" | "pay-fuel") =>
	page.locator(`[data-action="${name}"]`);

/** Ship markers painted on a space; `mainOnly` skips the faded travel ghosts. */
const markersOn = (page: Page, space: number, mainOnly = false) =>
	page.locator(
		`[data-tile="${space}"] [data-token]${mainOnly ? ":not([data-token-kind='ghost'])" : ""}`,
	);

/** No space may hold more than four markers, nor two markers in one sub-grid slot. */
async function expectNoStacking(page: Page): Promise<void> {
	const clusters = await page.evaluate(() =>
		Array.from(document.querySelectorAll("[data-tile]")).map((tile) =>
			Array.from(tile.querySelectorAll("[data-token]")).map((marker) =>
				marker.getAttribute("data-slot"),
			),
		),
	);
	for (const slots of clusters) {
		expect(slots.length).toBeLessThanOrEqual(4);
		expect(new Set(slots).size).toBe(slots.length);
	}
}

function watchErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	return errors;
}

test("the board, the deck and the four starting markers render", async ({ page }) => {
	const errors = watchErrors(page);
	await withScript(page, [6, 6, 6, 6]);
	await page.goto("/");

	await expect(page.locator("[data-tile]")).toHaveCount(28);
	// All four crews start parked on Earth, four separate sub-grid slots.
	await expect(page.locator("[data-tile='0'] [data-token]")).toHaveCount(4);
	// On a desktop window the command deck floats in the middle of the board…
	await expect(
		page.locator("[data-testid='center-hud'] [data-testid='command-deck']"),
	).toBeVisible();
	// …and it is mounted exactly once (no second copy under the ring).
	await expect(page.locator("[data-testid='command-deck']")).toHaveCount(1);
	await expect(page.locator(".hud-area")).toHaveCount(0);
	await expectNoStacking(page);

	// A rolling ship paints its destination marker before the turn is ended.
	await action(page, "roll").click();
	await expect(page.locator("[data-tile='12'] [data-token]")).toHaveCount(1);
	await expectNoStacking(page);
	expect(errors).toEqual([]);
});

test("the die rotates clockwise; wrap-around and wormholes pay the grant", async ({ page }) => {
	const errors = watchErrors(page);
	// Twelve 6+6 rolls: every leg of this scenario is exactly 12 spaces.
	await withScript(
		page,
		Array.from({ length: 16 }, () => 6),
	);
	await page.goto("/");

	// Lap 1 — all four ships fly Earth → Jupiter (0 → 12), one turn each.
	for (let seat = 0; seat < 4; seat += 1) {
		await expect(page.locator("[data-crew]")).toHaveCount(4);
		await expect(page.locator("[data-testid='dice-readout']")).toContainText(
			`Roll to move P${seat + 1}`,
		);
		await action(page, "roll").click();
		await expect(markersOn(page, 12)).toHaveCount(seat + 1);
		await expectNoStacking(page);
		await action(page, "end-turn").click();
	}

	// Lap 2 — Jupiter → Triangulum (12 → 24) warps 14 on past Earth to Whirlpool (10).
	await expect(markersOn(page, 12)).toHaveCount(4);
	for (let seat = 0; seat < 4; seat += 1) {
		await expect(markersOn(page, 10)).toHaveCount(seat);
		await expectNoStacking(page);
		await action(page, "roll").click();
		await expect(page.locator("[data-testid='event-feed']")).toContainText(
			"Warped through Triangulum to Whirlpool.",
		);
		await expect(page.locator("[data-testid='event-feed']")).toContainText(
			"Mission Grant: +200 CR.",
		);
		await expect(markersOn(page, 10)).toHaveCount(seat + 1);
		await expectNoStacking(page);
		await action(page, "end-turn").click();
	}

	expect(errors).toEqual([]);
});

test("the Event Horizon traps ships that fly in; fuel buys them out", async ({ page }) => {
	const errors = watchErrors(page);
	await withScript(page, [
		...Array.from({ length: 8 }, () => 6), // lap 1: Earth → Jupiter (6+6)
		...Array.from({ length: 8 }, () => 1), // lap 2: Jupiter → Black Hole (1+1)
		...Array.from({ length: 8 }, () => 3), // lap 3: burn fuel, then fly out (3+3)
	]);
	await page.goto("/");

	const fly = async () => {
		await action(page, "roll").click();
		await action(page, "end-turn").click();
	};

	for (let seat = 0; seat < 4; seat += 1) await fly(); // lap 1
	await expect(markersOn(page, 12, true)).toHaveCount(4); // all parked on Jupiter

	for (let seat = 0; seat < 4; seat += 1) {
		await expect(page.locator("[data-testid='trapped-alert']")).toHaveCount(0); // still free
		await action(page, "roll").click();
		await expect(page.locator("[data-testid='trapped-alert']")).toBeVisible(); // trapped
		await expect(markersOn(page, 14, true)).toHaveCount(seat + 1); // parked in the hole
		await expectNoStacking(page);
		await action(page, "end-turn").click();
	}

	for (let seat = 0; seat < 4; seat += 1) {
		await expect(page.locator("[data-testid='trapped-alert']")).toBeVisible();
		await expect(markersOn(page, 14, true)).toHaveCount(4 - seat);
		await expectNoStacking(page);
		await action(page, "pay-fuel").click();
		await expect(page.locator("[data-testid='trapped-alert']")).toHaveCount(0);
		await expect(page.locator("[data-testid='event-feed']")).toContainText(
			"Burned 50 CR of fuel to escape the Event Horizon.",
		);
		await action(page, "roll").click();
		await expect(page.locator("[data-testid='event-feed']")).toContainText(
			"Flew 6 spaces to Neptune.",
		);
		await action(page, "end-turn").click();
	}

	expect(errors).toEqual([]);
});
