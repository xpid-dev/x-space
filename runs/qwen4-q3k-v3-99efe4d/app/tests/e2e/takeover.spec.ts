import { expect, type Page, test } from "@playwright/test";
import { expectCredits, trackErrors } from "./helpers";

/**
 * Hostile Takeover E2E (Milestone 3): landing on an opponent's un-upgraded,
 * unmortgaged planet offers a 2× buyout — evaluated before rent. Accepting
 * transfers the world and skips rent; declining falls through to normal rent;
 * an unaffordable offer never appears. (The upgraded/mortgaged/own-planet
 * guards are covered by unit tests in game.test.ts.)
 */

interface Setup {
	credits?: number[];
	positions?: number[];
	own?: [number, number][];
}

async function startMatch(
	page: Page,
	dice: string,
	setup: Setup,
	enableTakeover = true,
): Promise<string[]> {
	const errors = trackErrors(page);
	const qs = new URLSearchParams({ dice });
	qs.set("setup", JSON.stringify(setup));
	await page.goto(`/?${qs.toString()}`);
	await expect(page.getByTestId("setup")).toBeVisible();
	if (enableTakeover) await page.getByTestId("mod-hostiletakeover").getByRole("switch").click();
	await page.getByTestId("count-2").click();
	await page.getByTestId("launch").click();
	await expect(page.getByTestId("board")).toBeVisible();
	return errors;
}

test("accepting seizes the planet at 2× price and skips rent", async ({ page }) => {
	// P0 starts at 1, rolls [2,2] → Mars (5, P1's, ¢100 unbuilt) → buyout ¢200.
	const errors = await startMatch(page, "2,2", {
		positions: [1, 0],
		own: [[1, 5]],
	});
	await page.getByTestId("roll").click();

	const dialog = page.locator('[data-testid="takeover-dialog"][data-state="open"]');
	await expect(dialog).toBeVisible();
	await expect(dialog).toContainText(/Seize Mars/i);
	await expectCredits(page, 0, 1500); // rent suppressed while the decision pends

	await page.getByTestId("takeover-accept").click();
	await expect(page.locator('[data-tile="5"]')).toHaveAttribute("data-owner", "0");
	await expectCredits(page, 0, 1300); // 1500 − 200
	await expectCredits(page, 1, 1700); // 1500 + 200
	await expect(page.getByTestId("end-turn")).toBeVisible();

	expect(errors).toEqual([]);
});

test("declining falls through to normal rent", async ({ page }) => {
	// Same landing, but the offer is declined: Mars base rent ¢8 is charged.
	const errors = await startMatch(page, "2,2", {
		positions: [1, 0],
		own: [[1, 5]],
	});
	await page.getByTestId("roll").click();
	await expect(page.locator('[data-testid="takeover-dialog"][data-state="open"]')).toBeVisible();
	await page.getByTestId("takeover-decline").click();

	await expect(page.locator('[data-tile="5"]')).toHaveAttribute("data-owner", "1");
	await expectCredits(page, 0, 1492); // 1500 − 8
	await expectCredits(page, 1, 1508);
	await expect(page.getByTestId("end-turn")).toBeVisible();

	expect(errors).toEqual([]);
});

test("an unaffordable offer never appears — rent applies directly", async ({ page }) => {
	// P0 holds ¢150 < ¢200 buyout: no takeover dialog, straight to rent ¢8.
	const errors = await startMatch(page, "2,2", {
		credits: [150, 1500],
		positions: [1, 0],
		own: [[1, 5]],
	});
	await page.getByTestId("roll").click();
	await expect(page.locator('[data-testid="takeover-dialog"][data-state="open"]')).toHaveCount(0);
	await expectCredits(page, 0, 142); // 150 − 8
	await expect(page.getByTestId("end-turn")).toBeVisible();

	expect(errors).toEqual([]);
});
