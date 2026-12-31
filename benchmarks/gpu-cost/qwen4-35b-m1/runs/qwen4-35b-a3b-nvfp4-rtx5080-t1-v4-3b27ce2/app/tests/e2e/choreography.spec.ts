import { expect, type Page, test } from "@playwright/test";

/**
 * Choreography regression specs. These deliberately run with REAL motion:
 * `prefers-reduced-motion` skips the director entirely (instant settle), so
 * the beat choreography under test here only exists at no-preference motion.
 * Do NOT add `test.use({ reducedMotion: "reduce" })` to this file.
 */

function trackErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

test("first roll of a match holds the token on its start tile during the dice tumble", async ({
	page,
}) => {
	// QA-1 regression: `visualTiles` used to be empty until the first sync,
	// so FleetLayer/Board fell back to the already-settled engine position —
	// the token teleported to the destination (tile 5) for the whole tumble
	// and rewound to tile 1 when the flight began. The token must now hold
	// its start tile until the dice settle, then fly tile-by-tile.
	const errors = trackErrors(page);
	await page.goto("/?xspace-test");
	await page.getByTestId("seat-2").click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("roll-dice")).toBeVisible();
	await page.evaluate(() => window.__xspace?.seedDice([2, 3])); // 0 → 5
	await page.getByTestId("roll-dice").click();

	const token = page.locator('[data-player-id="0"]');
	// Sample the token on every poll tick while the dice tumble (650ms): it
	// must never leave the start tile.
	const tilesDuringTumble = new Set<string>();
	await expect
		.poll(
			async () => {
				const phase = await page.locator("[data-dice-phase]").getAttribute("data-dice-phase");
				if (phase !== "tumbling") return "tumble-over";
				tilesDuringTumble.add((await token.getAttribute("data-token-tile")) ?? "?");
				return "tumbling";
			},
			{ timeout: 8_000 },
		)
		.toBe("tumble-over");
	expect([...tilesDuringTumble]).toEqual(["0"]);

	// The flight then advances and settles on the destination.
	await expect(token).toHaveAttribute("data-token-tile", "5", { timeout: 10_000 });
	expect(errors).toEqual([]);
});
