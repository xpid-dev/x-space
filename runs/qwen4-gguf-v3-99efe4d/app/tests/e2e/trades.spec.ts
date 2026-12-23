import { expect, test } from "@playwright/test";
import {
	collectErrors,
	endTurn,
	getState,
	getTrade,
	roll,
	setOwner,
	startMatch,
	waitForSaveSlot,
} from "./support";

/** Opens the composer for the active pilot and fills the "You give" credits. */
async function giveCredits(page: import("@playwright/test").Page, amount: string): Promise<void> {
	await page.getByTestId("trade-button").click();
	await expect(page.getByTestId("trade-dialog")).toBeVisible();
	await page.getByTestId("m7-trade-give-credits").fill(amount);
}

test.describe("Direct Asset Trading (M7)", () => {
	test("a Human proposes credits and the Human recipient accepts — atomic transfer", async ({
		page,
	}) => {
		const errors = collectErrors(page);
		await startMatch(page, 2);

		// Seat 0 (active) offers 200₡ to seat 1 for nothing in return.
		await giveCredits(page, "200");
		await page.getByTestId("trade-submit").click();
		await expect(page.getByTestId("trade-dialog")).toHaveCount(0);

		// The offer is pending and seats 1's inbox lights the Trade control.
		const offer = await getTrade(page);
		expect(offer).toMatchObject({ fromId: 0, toId: 1 });
		expect(offer?.from.credits).toBe(200);
		expect(offer?.to.credits).toBe(0);
		await expect(page.getByTestId("trade-inbox-badge")).toBeVisible();

		// Seat 1 answers from the inbox — the same control now reviews.
		await page.getByTestId("trade-button").click();
		await expect(page.getByTestId("trade-review")).toBeVisible();
		await expect(page.getByTestId("trade-review-summary")).toContainText("200");
		await page.getByTestId("trade-accept").click();

		// Atomic settlement: exactly 200₡ moved and the offer is resolved.
		await expect(page.getByTestId("trade-dialog")).toHaveCount(0);
		const state = await getState(page);
		expect(state?.players[0].credits).toBe(1300);
		expect(state?.players[1].credits).toBe(1700);
		expect(await getTrade(page)).toBeNull();

		expect(errors).toEqual([]);
	});

	test("the recipient can decline — nothing moves", async ({ page }) => {
		const errors = collectErrors(page);
		await startMatch(page, 2);

		await giveCredits(page, "200");
		await page.getByTestId("trade-submit").click();
		await expect(page.getByTestId("trade-dialog")).toHaveCount(0);

		// Seat 1 declines from the inbox.
		await page.getByTestId("trade-button").click();
		await expect(page.getByTestId("trade-review")).toBeVisible();
		await page.getByTestId("trade-decline").click();

		// The offer is resolved and both balances are untouched.
		await expect(page.getByTestId("trade-dialog")).toHaveCount(0);
		const state = await getState(page);
		expect(state?.players[0].credits).toBe(1500);
		expect(state?.players[1].credits).toBe(1500);
		expect(await getTrade(page)).toBeNull();
		await expect(page.getByTestId("trade-inbox-badge")).toHaveCount(0);

		expect(errors).toEqual([]);
	});

	test("a pending offer survives a mid-trade reload", async ({ page }) => {
		const errors = collectErrors(page);
		await startMatch(page, 2);

		await giveCredits(page, "250");
		await page.getByTestId("trade-submit").click();
		await expect(page.getByTestId("trade-dialog")).toHaveCount(0);
		await waitForSaveSlot(page, "pendingTrade");

		await page.reload();
		await expect(page.getByTestId("resume-prompt")).toBeVisible();
		await page.getByTestId("resume-button").click();
		await expect(page.getByTestId("board")).toBeVisible();

		// The offer is exactly as it was proposed, and the inbox still shows it.
		const offer = await getTrade(page);
		expect(offer).toMatchObject({ fromId: 0, toId: 1 });
		expect(offer?.from.credits).toBe(250);
		await expect(page.getByTestId("trade-inbox-badge")).toBeVisible();

		expect(errors).toEqual([]);
	});

	test("a Human offer is answered by an AI Pilot on its turn", async ({ page }) => {
		const errors = collectErrors(page);

		// Seat 1 is an AI Pilot on the conservative profile; seat 0 stays Human.
		await page.goto("/");
		await page.getByTestId("crew-2").click();
		await page.getByTestId("seat-ai-1").click();
		await page.getByTestId("profile-select-1").selectOption("conservative");
		await page.getByTestId("launch-button").click();
		await expect(page.getByTestId("board")).toBeVisible();
		await page.evaluate(() => {
			window.__spaceMonopoly?.setDeck("cosmicAnomaly", ["eclipse"]);
			window.__spaceMonopoly?.setDeck("subspaceTransmission", ["relayBonus"]);
		});

		// Seat 0 owns the Andromeda galaxy (index 3) so its own landing is inert:
		// resolveLanding returns "none" for a self-owned galaxy — no dialog, no rent.
		await setOwner(page, 3, 0);

		// The Human offers the AI 300₡ for nothing. It scores +300 for the
		// conservative recipient (accept threshold 100), so the AI takes it.
		await giveCredits(page, "300");
		await page.getByTestId("trade-submit").click();
		await expect(page.getByTestId("trade-dialog")).toHaveCount(0);
		expect(await getTrade(page)).toMatchObject({ fromId: 0, toId: 1 });

		// Finish the Human turn on the inert galaxy, then hand over the controls.
		await roll(page, 0, 1, 2, "3"); // 1+2 pips → Andromeda (self-owned) → no dialog
		await endTurn(page);

		// The AI answers the pending offer at the start of its own turn. The Human
		// balance is stable throughout (the Human no longer acts this turn).
		await expect.poll(async () => await getTrade(page), { timeout: 15_000 }).toBeNull();
		const state = await getState(page);
		expect(state?.players[0].credits).toBe(1200); // paid the 300₡ it offered

		expect(errors).toEqual([]);
	});
});
