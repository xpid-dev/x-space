import { expect, type Page, test } from "@playwright/test";
import { trackErrors } from "./helpers";

/**
 * Setup E2E (Milestone 3): custom names, ship colors/icons, and the three
 * Fast-Pace Modifiers — all configured before launch, with Quick Start's deal
 * observable on the board. Runs at desktop and mobile viewports.
 */

async function launch(page: Page): Promise<void> {
	await page.getByTestId("count-2").click();
	await page.getByTestId("launch").click();
	await expect(page.getByTestId("board")).toBeVisible();
}

test("custom names, hull colors, and icons configure the crew", async ({ page }) => {
	const errors = trackErrors(page);
	await page.goto("/");
	await expect(page.getByTestId("setup")).toBeVisible();

	// Rename ship 1, pick the purple hull, pick the satellite icon.
	await page.getByTestId("name-0").fill("Nova");
	await page.getByTestId("swatch-0-4").click();
	await expect(page.getByTestId("swatch-0-4")).toHaveAttribute("aria-pressed", "true");
	await page.getByTestId("iconbtn-0-1").click();
	await expect(page.getByTestId("iconbtn-0-1")).toHaveAttribute("aria-pressed", "true");

	await launch(page);
	await expect(page.locator(".hud-player-name")).toHaveText("Nova");
	await expect(page.locator('[data-player="0"]')).toHaveAttribute(
		"style",
		/#[0-9a-f]+|--ship:\s*#c084fc/i,
	);
	expect(errors).toEqual([]);
});

test("hull colors stay unique — claiming a worn hull swaps it (QA-1)", async ({ page }) => {
	const errors = trackErrors(page);
	await page.goto("/");
	await page.getByTestId("count-4").click();

	// Player 1 claims Player 2's default pink hull — the two hulls swap, so a
	// duplicate never reaches the board (defaults alone collide: P1 pink = P2).
	await page.getByTestId("swatch-0-1").click();
	await expect(page.getByTestId("swatch-0-1")).toHaveAttribute("aria-pressed", "true");
	// Ship 2 now wears Ship 1's old blue; the pink swatch in Ship 2's row is
	// badged as owned by Ship 1 and no longer pressed.
	await expect(page.getByTestId("swatch-1-0")).toHaveAttribute("aria-pressed", "true");
	await expect(page.getByTestId("swatch-1-1")).toHaveAttribute("data-claimed-by", "1");
	await expect(page.getByTestId("swatch-1-1")).toHaveAttribute("aria-pressed", "false");

	await page.getByTestId("launch").click();
	await expect(page.getByTestId("board")).toBeVisible();

	// Every token on Earth wears a distinct hull color — pixel-identical ships
	// are the exact defect this guards against.
	const ships = await page
		.locator(".token[data-player]")
		.evaluateAll((els) =>
			els.map((el) => (el as HTMLElement).style.getPropertyValue("--ship").trim()),
		);
	expect(ships).toEqual(["#f472b6", "#38bdf8", "#a3e635", "#fbbf24"]);
	expect(new Set(ships).size).toBe(4);
	expect(errors).toEqual([]);
});

test("reserve hulls never phantom-claim in a smaller crew (QA-1)", async ({ page }) => {
	const errors = trackErrors(page);
	await page.goto("/");
	// Default 2-player crew: ships 3/4 are reserves, so their default hulls
	// (lime/amber) must not show phantom owner badges.
	await expect(page.getByTestId("swatch-0-2")).not.toHaveAttribute("data-claimed-by");
	await expect(page.getByTestId("swatch-1-3")).not.toHaveAttribute("data-claimed-by");
	// The genuinely cross-claimed hulls still badge their real owner.
	await expect(page.getByTestId("swatch-0-1")).toHaveAttribute("data-claimed-by", "2");
	await expect(page.getByTestId("swatch-1-0")).toHaveAttribute("data-claimed-by", "1");

	// Claiming a reserve hull still works — it swaps with the invisible slot.
	await page.getByTestId("swatch-0-2").click();
	await expect(page.getByTestId("swatch-0-2")).toHaveAttribute("aria-pressed", "true");

	// Growing the crew to 4 after claiming a reserve hull must not collide:
	// every ship's selected swatch is a distinct color.
	await page.getByTestId("count-4").click();
	const pressed = await page
		.locator(".setup-swatch--on")
		.evaluateAll((els) =>
			els.map((el) => (el as HTMLElement).style.getPropertyValue("--swatch").trim()),
		);
	expect(pressed).toHaveLength(4);
	expect(new Set(pressed).size).toBe(4);
	expect(errors).toEqual([]);
});

test("Quick Start deals two unowned planets to each ship", async ({ page }) => {
	const errors = trackErrors(page);
	await page.goto("/");
	await page.getByTestId("mod-quickstart").getByRole("switch").click();
	await expect(page.getByTestId("mod-quickstart").getByRole("switch")).toHaveAttribute(
		"data-state",
		"checked",
	);
	await launch(page);

	// Exactly two owned tiles per player, and the log records the deal.
	await expect(page.locator('[data-owner="0"]')).toHaveCount(2);
	await expect(page.locator('[data-owner="1"]')).toHaveCount(2);
	await expect(page.getByTestId("activity-log")).toContainText(/Quick Start/i);
	expect(errors).toEqual([]);
});

test("modifiers default off and can be toggled before launch", async ({ page }) => {
	const errors = trackErrors(page);
	await page.goto("/");
	for (const id of ["mod-quickstart", "mod-turnlimit", "mod-hostiletakeover"]) {
		await expect(page.getByTestId(id).getByRole("switch")).toHaveAttribute(
			"data-state",
			"unchecked",
		);
	}
	await page.getByTestId("mod-turnlimit").getByRole("switch").click();
	await page.getByTestId("mod-hostiletakeover").getByRole("switch").click();
	await expect(page.getByTestId("mod-turnlimit").getByRole("switch")).toHaveAttribute(
		"data-state",
		"checked",
	);
	await expect(page.getByTestId("mod-hostiletakeover").getByRole("switch")).toHaveAttribute(
		"data-state",
		"checked",
	);
	await launch(page);
	// The round chip renders from match state.
	await expect(page.getByTestId("round")).toContainText(/Round 1/i);
	expect(errors).toEqual([]);
});

test("Help opens from the setup screen and returns without starting a match", async ({ page }) => {
	const errors = trackErrors(page);
	await page.goto("/");
	await page.getByTestId("help").click();
	await expect(page.getByTestId("help")).toBeVisible();
	await expect(page.getByTestId("help-back")).toBeVisible();
	await page.getByTestId("help-back").click();
	await expect(page.getByTestId("setup")).toBeVisible();
	await expect(page.getByTestId("board")).toHaveCount(0);
	expect(errors).toEqual([]);
});
