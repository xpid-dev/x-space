import { expect, type Page, test } from "@playwright/test";

/**
 * Milestone 7 E2E: Orbital Auctions + Direct Asset Trading
 * (docs/8-milestone-trading-auctions.md §4). Runs at desktop (1440×900) and
 * mobile (390×844) via the project matrix — the auction ladder, the all-pass
 * path, the never-free sole-bidder claim, AI pilot bidding, and every trade
 * flow (gift / lopsided / fair swap, human review, locked sectors, CTA
 * gating). Zero deadlocks: every flow converges to a rolling phase.
 *
 * Determinism: seeded dice + the AI's pure valuation (conservative profile:
 * bidValueRatio 0.85, bidReserve 200; trade acceptRatio 1.1, thruster 70,
 * cashReserve 150) make every AI decision predictable.
 */

function trackErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function seamState(page: Page) {
	return page.evaluate(() => window.__xspace?.getState() ?? null);
}

/** Poll the seam until `predicate` holds (no blind sleeps). */
async function pollState(
	page: Page,
	predicate: (state: NonNullable<Awaited<ReturnType<typeof seamState>>>) => boolean,
	timeout = 20_000,
) {
	await expect
		.poll(
			async () => {
				const state = await seamState(page);
				return state !== null && predicate(state);
			},
			{ timeout, message: "seam state predicate" },
		)
		.toBe(true);
}

interface SeedOptions {
	rolls?: ReadonlyArray<readonly [number, number]>;
	pos?: { player: number; pos: number };
	credits?: { player: number; credits: number };
	ownership?: { player: number; tile: number; outposts?: number }[];
}

async function launchMission(page: Page, aiSeat1 = false): Promise<void> {
	await page.goto("/");
	await expect(page.getByRole("heading", { name: "SPACE MONOPOLY" })).toBeVisible();
	if (aiSeat1) {
		await page.locator(".seat-card").nth(1).locator('[data-action="seat-ai"]').click();
	}
	await page.getByRole("button", { name: /LAUNCH MISSION/i }).click();
	await expect(page.locator('[data-tile="0"]')).toBeVisible();
}

async function seed(page: Page, options: SeedOptions = {}): Promise<void> {
	await page.evaluate(
		({ rolls, pos, credits, ownership }) => {
			const seam = window.__xspace;
			if (!seam) throw new Error("window.__xspace test seam is missing");
			if (rolls) seam.seedRolls(rolls);
			if (pos) seam.setPosition(pos.player, pos.pos);
			if (credits) seam.setCredits(credits.player, credits.credits);
			for (const entry of ownership ?? []) {
				seam.setOwnership(entry.player, entry.tile, {
					ownerId: entry.player,
					outposts: entry.outposts ?? 0,
					starbase: false,
					mortgaged: false,
				});
			}
		},
		{
			rolls: options.rolls ?? null,
			pos: options.pos ?? null,
			credits: options.credits ?? null,
			ownership: options.ownership ?? null,
		},
	);
}

function tile(page: Page, index: number) {
	return page.locator(`[data-tile="${index}"]`);
}

function standing(page: Page, playerId: number) {
	return page.locator(`[data-standing="${playerId}"]`);
}

async function clickRoll(page: Page): Promise<void> {
	await page.getByRole("button", { name: /ROLL DICE/i }).click();
}

/** QA-7 regression: every listed control sits fully inside the dialog frame
 *  at rest — no scroll needed, nothing clipped at the fold. Polls through
 *  the 330ms depth-settle animation. */
async function expectFullyInsideFrame(page: Page, actions: readonly string[]): Promise<void> {
	const frame = page.locator(".frame-content");
	await expect
		.poll(
			async () => {
				const frameBox = await frame.boundingBox();
				if (frameBox === null) return false;
				for (const action of actions) {
					const box = await page.locator(`[data-action="${action}"]`).boundingBox();
					if (box === null) return false;
					const inside =
						box.x >= frameBox.x - 1 &&
						box.y >= frameBox.y - 1 &&
						box.x + box.width <= frameBox.x + frameBox.width + 1 &&
						box.y + box.height <= frameBox.y + frameBox.height + 1;
					if (!inside) return false;
				}
				return true;
			},
			{
				timeout: 5_000,
				message: `controls fully inside the frame: ${actions.join(", ")}`,
			},
		)
		.toBe(true);
}

/** Roll onto unclaimed Venus and pass — the auction opens (2 solvent seats). */
async function landAndPassOnVenus(page: Page): Promise<void> {
	await seed(page, { rolls: [[1, 1]] }); // 0 + 2 → Venus (2), price 60
	await clickRoll(page);
	await expect(page.locator('[data-dialog="buy"]')).toBeVisible();
	await page.getByRole("button", { name: /^PASS$/ }).click();
	await expect(page.locator('[data-dialog="auction"]')).toBeVisible();
}

const auctionDialog = (page: Page) => page.locator('[data-dialog="auction"]');
const tradeDialog = (page: Page) => page.locator('[data-dialog="trade"]');

test.describe("Space Monopoly — orbital auctions (M7)", () => {
	test("the bid ladder rises, the final seat claims, and the turn resumes", async ({ page }) => {
		const errors = trackErrors(page);
		await launchMission(page);
		await landAndPassOnVenus(page);

		// Opening terms: list 60, opening bid 10 (10% floor), hard cap 60.
		await expect(page.locator("[data-auction-price]")).toHaveAttribute("data-auction-price", "60");
		await expect(page.locator("[data-auction-bid]")).toContainText("OPENING PENDING");
		await expect(page.locator("[data-auction-cap]")).toHaveAttribute("data-auction-cap", "60");
		await expect(page.locator('[data-roster-seat="0"]')).toContainText("ON THE CLOCK");

		// Lander heads the order: P0 bids 20, P1 raises to 30.
		await page.locator("#auction-bid").fill("20");
		await expect(page.locator('[data-action="bid"]')).toContainText("BID — 20 CR");
		await page.locator('[data-action="bid"]').click();
		await expect(page.locator("[data-auction-bid]")).toHaveAttribute("data-auction-bid", "20");
		await expect(page.locator('[data-roster-seat="0"]')).toContainText("HIGH BIDDER");
		await expect(page.locator('[data-roster-seat="1"]')).toContainText("ON THE CLOCK");

		await page.locator("#auction-bid").fill("30");
		await page.locator('[data-action="bid"]').click();
		await expect(page.locator("[data-auction-bid]")).toHaveAttribute("data-auction-bid", "30");

		// Below the minimum raise the BID control stays disabled.
		await page.locator("#auction-bid").fill("5");
		await expect(page.locator('[data-action="bid"]')).toBeDisabled();
		await page.locator("#auction-bid").fill("30");

		// P0 drops; the sole remaining seat claims at the standing bid.
		await page.getByRole("button", { name: /^DROP OUT$/ }).click();
		await expect(page.locator('[data-action="claim"]')).toContainText("CLAIM — 30 CR");
		await page.locator('[data-action="claim"]').click();

		await expect(auctionDialog(page)).toBeHidden();
		await expect(tile(page, 2)).toHaveAttribute("data-owner", "1");
		await expect(standing(page, 1)).toHaveAttribute("data-credits", "1470");
		await expect(page.getByRole("button", { name: /END TURN/i })).toBeVisible();
		await expect(
			page.locator("[data-log-line]", { hasText: /wins the auction for Venus/ }).first(),
		).toBeVisible();
		expect(errors).toEqual([]);
	});

	test("every bidder dropping leaves the sector unclaimed (all-pass)", async ({ page }) => {
		const errors = trackErrors(page);
		await launchMission(page);
		await landAndPassOnVenus(page);

		await page.getByRole("button", { name: /^DROP OUT$/ }).click();
		await page.getByRole("button", { name: /LEAVE UNCLAIMED/i }).click();

		await expect(auctionDialog(page)).toBeHidden();
		await expect(tile(page, 2)).toHaveAttribute("data-owner", "");
		await expect(standing(page, 0)).toHaveAttribute("data-credits", "1500");
		await expect(standing(page, 1)).toHaveAttribute("data-credits", "1500");
		await expect(
			page.locator("[data-log-line]", { hasText: /remains unclaimed/ }).first(),
		).toBeVisible();
		await expect(page.getByRole("button", { name: /END TURN/i })).toBeVisible();
		expect(errors).toEqual([]);
	});

	test("the sole bidder claims at the opening bid — never for free", async ({ page }) => {
		const errors = trackErrors(page);
		await launchMission(page);
		await landAndPassOnVenus(page);

		await page.getByRole("button", { name: /^DROP OUT$/ }).click();
		await expect(page.locator('[data-action="claim"]')).toContainText("CLAIM — 10 CR");
		await page.locator('[data-action="claim"]').click();

		await expect(tile(page, 2)).toHaveAttribute("data-owner", "1");
		await expect(standing(page, 1)).toHaveAttribute("data-credits", "1490");
		expect(errors).toEqual([]);
	});

	test("an AI pilot bids the minimum and claims as the last seat standing", async ({ page }) => {
		const errors = trackErrors(page);
		await launchMission(page, true); // seat 1 = AI (conservative)
		await landAndPassOnVenus(page);

		// P0 drops → the AI is the final seat standing. Conservative
		// ceiling: 60 × 0.85 = 51 ≥ 10 opening → claims at the opening bid.
		await page.getByRole("button", { name: /^DROP OUT$/ }).click();
		await expect(page.locator('[data-ai-chip="1"]')).toBeVisible();
		await pollState(page, (s) => s.ownership[2]?.ownerId === 1 && s.phase === "rolling");

		await expect(auctionDialog(page)).toBeHidden();
		await expect(tile(page, 2)).toHaveAttribute("data-owner", "1");
		await expect(standing(page, 1)).toHaveAttribute("data-credits", "1490");
		expect(errors).toEqual([]);
	});
});

test.describe("Space Monopoly — direct asset trading (M7)", () => {
	test("a gift toward an AI pilot is always accepted", async ({ page }) => {
		const errors = trackErrors(page);
		await launchMission(page, true);
		await page.locator('[data-action="open-trade"]').click();
		await expect(tradeDialog(page)).toBeVisible();

		await page.locator("#credits-0").fill("100");
		await page.locator('[data-action="propose-trade"]').click();

		await expect(page.locator("[data-trade-verdict]")).toHaveAttribute(
			"data-trade-verdict",
			"accepted",
		);
		const state = await seamState(page);
		expect(state?.players[0]?.credits).toBe(1400);
		expect(state?.players[1]?.credits).toBe(1600);
		await expect(
			page.locator("[data-log-line]", { hasText: /Trade executed/ }).first(),
		).toBeVisible();

		await page.locator('[data-action="trade-close"]').click();
		await expect(tradeDialog(page)).toBeHidden();
		expect(errors).toEqual([]);
	});

	test("a lopsided offer is declined, and an empty proposal is rejected inline", async ({
		page,
	}) => {
		const errors = trackErrors(page);
		await launchMission(page, true);
		await seed(page, { ownership: [{ player: 1, tile: 2 }] }); // AI owns Venus
		await page.locator('[data-action="open-trade"]').click();

		// Receive the AI's Venus for nothing: declined (0 < 1.1 × 60).
		await page.locator('[data-trade-tile="2"]').click();
		await page.locator('[data-action="propose-trade"]').click();
		await expect(page.locator("[data-trade-verdict]")).toHaveAttribute(
			"data-trade-verdict",
			"declined",
		);
		const state = await seamState(page);
		expect(state?.ownership[2]?.ownerId).toBe(1);
		expect(state?.players[0]?.credits).toBe(1500);
		expect(state?.players[1]?.credits).toBe(1500);
		await expect(page.locator("[data-log-line]", { hasText: /declines/ }).first()).toBeVisible();

		// Re-open and propose literally nothing: inline validation error.
		await page.locator('[data-action="trade-close"]').click();
		await page.locator('[data-action="open-trade"]').click();
		await page.locator('[data-action="propose-trade"]').click();
		await expect(page.locator("[data-trade-error]")).toHaveAttribute(
			"data-trade-error",
			"emptyOffer",
		);
		await expect(page.getByText("Nothing to trade yet")).toBeVisible();
		expect(errors).toEqual([]);
	});

	test("a fair sector-for-credits swap is accepted by the AI", async ({ page }) => {
		const errors = trackErrors(page);
		await launchMission(page, true);
		await seed(page, { ownership: [{ player: 1, tile: 2 }] }); // AI owns Venus
		await page.locator('[data-action="open-trade"]').click();

		// 150 CR ≥ 1.1 × 60 (acceptRatio) and the AI keeps ≥ 150 reserve.
		await page.locator("#credits-0").fill("150");
		await page.locator('[data-trade-tile="2"]').click();
		await page.locator('[data-action="propose-trade"]').click();

		await expect(page.locator("[data-trade-verdict]")).toHaveAttribute(
			"data-trade-verdict",
			"accepted",
		);
		await expect(tile(page, 2)).toHaveAttribute("data-owner", "0");
		await expect(standing(page, 0)).toHaveAttribute("data-credits", "1350");
		await expect(standing(page, 1)).toHaveAttribute("data-credits", "1650");
		expect(errors).toEqual([]);
	});

	test("human recipients review, accept, decline, and withdraw proposals", async ({ page }) => {
		const errors = trackErrors(page);
		await launchMission(page); // 2P both human
		await page.locator('[data-action="open-trade"]').click();
		await page.locator("#credits-0").fill("100");
		await page.locator('[data-action="propose-trade"]').click();

		// Parked proposal → the recipient's review view (QA-11: one perspective —
		// the viewer's seat is YOU, the counterparty keeps its name, and empty
		// sides carry explicit copy instead of a bare em-dash).
		await expect(page.locator('[data-dialog="trade-review"]')).toBeVisible();
		await expect(page.locator('[data-dialog="trade-review"]')).toContainText("proposes to");
		const reviewLabels = page.locator('[data-dialog="trade-review"] + .stat-grid dt');
		await expect(reviewLabels.nth(0)).toHaveText("YOU RECEIVE");
		await expect(reviewLabels.nth(1)).toHaveText("YOU HAND OVER");
		await expect(page.locator("[data-review-receive]")).toHaveText("100 CR");
		await expect(page.locator("[data-review-give]")).toHaveText("NOTHING TO HAND OVER");

		await page.locator('[data-action="accept-trade"]').click();
		let state = await seamState(page);
		expect(state?.players[0]?.credits).toBe(1400);
		expect(state?.players[1]?.credits).toBe(1600);

		// Back at compose: propose 50, then decline it.
		await page.locator("#credits-0").fill("50");
		await page.locator('[data-action="propose-trade"]').click();
		await expect(page.locator('[data-dialog="trade-review"]')).toBeVisible();
		await page.locator('[data-action="decline-trade"]').click();
		state = await seamState(page);
		expect(state?.players[0]?.credits).toBe(1400);
		expect(state?.players[1]?.credits).toBe(1600);
		await expect(page.locator("[data-log-line]", { hasText: /declines/ }).first()).toBeVisible();

		// Withdraw parks nothing: the dialog closes clean.
		await page.locator("#credits-0").fill("10");
		await page.locator('[data-action="propose-trade"]').click();
		await expect(page.locator('[data-dialog="trade-review"]')).toBeVisible();
		await page.locator('[data-action="withdraw-trade"]').click();
		await expect(tradeDialog(page)).toBeHidden();
		expect(errors).toEqual([]);
	});

	test("upgraded sectors render locked with an explanatory note", async ({ page }) => {
		const errors = trackErrors(page);
		await launchMission(page);
		await seed(page, { ownership: [{ player: 0, tile: 2, outposts: 1 }] });
		await page.locator('[data-action="open-trade"]').click();

		const locked = page.getByRole("button", { name: /Venus · LOCKED/i });
		await expect(locked).toBeDisabled();
		await expect(page.locator("[data-trade-note]")).toBeVisible();
		await expect(page.locator('[data-trade-tile="2"]')).toHaveCount(0);
		expect(errors).toEqual([]);
	});

	test("the trade CTA is gated to turn management", async ({ page }) => {
		const errors = trackErrors(page);
		await launchMission(page);
		await expect(page.locator('[data-action="open-trade"]')).toBeVisible();

		// Landing decision + open auction both hide the CTA.
		await seed(page, { rolls: [[1, 1]] });
		await clickRoll(page);
		await expect(page.locator('[data-dialog="buy"]')).toBeVisible();
		await expect(page.locator('[data-action="open-trade"]')).toHaveCount(0);
		await page.getByRole("button", { name: /^PASS$/ }).click();
		await expect(auctionDialog(page)).toBeVisible();
		await expect(page.locator('[data-action="open-trade"]')).toHaveCount(0);

		// Resolve the auction → back to rolling → the CTA returns.
		await page.getByRole("button", { name: /^DROP OUT$/ }).click();
		await page.getByRole("button", { name: /LEAVE UNCLAIMED/i }).click();
		await expect(auctionDialog(page)).toBeHidden();
		await expect(page.locator('[data-action="open-trade"]')).toBeVisible();
		expect(errors).toEqual([]);
	});

	test("the trade dialog keeps its primary actions visible at rest (QA-7)", async ({ page }) => {
		const errors = trackErrors(page);
		await launchMission(page);
		// Both seats hold sectors → the tallest compose state, past the fold.
		await seed(page, {
			ownership: [
				{ player: 0, tile: 2 },
				{ player: 1, tile: 3 },
			],
		});
		await page.locator('[data-action="open-trade"]').click();
		await expect(tradeDialog(page)).toBeVisible();

		// The overflow condition QA measured must still exist…
		const bodyOverflow = await page
			.locator(".frame-body")
			.evaluate((el) => el.scrollHeight - el.clientHeight);
		expect(bodyOverflow).toBeGreaterThan(0);

		// …yet PROPOSE / CLOSE stay fully inside the frame at rest, no scroll.
		await expectFullyInsideFrame(page, ["propose-trade", "trade-close"]);

		// The review row (three buttons) holds the same guarantee.
		await page.locator("#credits-0").fill("10");
		await page.locator('[data-action="propose-trade"]').click();
		await expect(page.locator('[data-dialog="trade-review"]')).toBeVisible();
		await expectFullyInsideFrame(page, ["accept-trade", "decline-trade", "withdraw-trade"]);
		expect(errors).toEqual([]);
	});
});
