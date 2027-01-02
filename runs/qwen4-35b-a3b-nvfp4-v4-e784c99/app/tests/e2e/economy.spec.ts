import { expect, type Page, test } from "@playwright/test";

/**
 * Milestone 2 E2E: the core economy loop against the built preview — Buy/Pass
 * ownership, rent transfer, on-landing upgrades, liquidation → bankruptcy →
 * Victory, and the scrollable Mission Dispatch log. Deterministic dice via
 * the typed `window.__xspace` seam; settled-state assertions only.
 */

type SeededRoll = readonly [number, number];

function trackErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launchMission(page: Page, crew: 2 | 3 | 4 = 2): Promise<void> {
	await page.goto("/");
	await expect(page.getByRole("heading", { name: "SPACE MONOPOLY" })).toBeVisible();
	if (crew !== 2) {
		await page.getByRole("button", { name: `${crew} PLAYERS` }).click();
	}
	await page.getByRole("button", { name: /LAUNCH MISSION/i }).click();
	await expect(page.locator('[data-tile="0"]')).toBeVisible();
}

async function seed(
	page: Page,
	options: {
		rolls?: SeededRoll[];
		position?: { player: number; pos: number };
		credits?: { player: number; credits: number };
		ownership?: Array<{ player: number; tile: number; outposts?: number }>;
	},
): Promise<void> {
	await page.evaluate(
		({ rolls, position, credits, ownership }) => {
			const seam = window.__xspace;
			if (!seam) throw new Error("window.__xspace test seam is missing");
			if (rolls) seam.seedRolls(rolls);
			if (position) seam.setPosition(position.player, position.pos);
			if (credits) seam.setCredits(credits.player, credits.credits);
			for (const claim of ownership ?? []) {
				seam.setOwnership(claim.player, claim.tile, {
					ownerId: claim.player,
					outposts: claim.outposts ?? 0,
					starbase: false,
					mortgaged: false,
				});
			}
		},
		{
			rolls: options.rolls ?? null,
			position: options.position ?? null,
			credits: options.credits ?? null,
			ownership: options.ownership ?? null,
		},
	);
}

function standing(page: Page, playerId: number) {
	return page.locator(`[data-standing="${playerId}"]`);
}

function tile(page: Page, index: number) {
	return page.locator(`[data-tile="${index}"]`);
}

async function clickRoll(page: Page): Promise<void> {
	await page.getByRole("button", { name: /ROLL DICE/i }).click();
}

test.describe("Space Monopoly — core economy", () => {
	test("Buy prompt claims an unclaimed sector with ownership chrome", async ({ page }) => {
		const errors = trackErrors(page);
		await launchMission(page, 2);
		// 0 + (1+1) → Venus (2), unclaimed.
		await seed(page, { rolls: [[1, 1]] });
		await clickRoll(page);
		await expect(page.locator('[data-dialog="buy"]')).toBeVisible();
		await page.getByRole("button", { name: /^BUY/ }).click();
		// Dialog closes; tile shows the owner ring + data chrome; credits pay out.
		await expect(page.locator('[data-dialog="buy"]')).toHaveCount(0);
		await expect(tile(page, 2)).toHaveAttribute("data-owner", "0");
		await expect(tile(page, 2)).toHaveAttribute("data-outposts", "0");
		await expect(standing(page, 0)).toHaveAttribute("data-credits", "1440");
		expect(errors).toEqual([]);
	});

	test("PASS leaves the sector unclaimed and the turn manual", async ({ page }) => {
		const errors = trackErrors(page);
		await launchMission(page, 2);
		await seed(page, { rolls: [[2, 1]] }); // 0 → 3 Andromeda
		await clickRoll(page);
		await expect(page.locator('[data-dialog="buy"]')).toBeVisible();
		await page.getByRole("button", { name: /^PASS$/ }).click();
		// M7: the pass opens an orbital auction — both seats drop out and the
		// sector stays unclaimed (the spec's all-pass path).
		const auction = page.locator('[data-dialog="auction"]');
		await expect(auction).toBeVisible();
		await page.getByRole("button", { name: /^DROP OUT$/ }).click();
		await page.getByRole("button", { name: /LEAVE UNCLAIMED/i }).click();
		await expect(auction).toBeHidden();
		await expect(tile(page, 3)).toHaveAttribute("data-owner", "");
		await expect(standing(page, 0)).toHaveAttribute("data-credits", "1500");
		await page.getByRole("button", { name: /END TURN/i }).click();
		await expect(standing(page, 1)).toHaveAttribute("data-credits", "1500");
		expect(errors).toEqual([]);
	});

	test("rent transfers automatically to the rival owner on landing", async ({ page }) => {
		const errors = trackErrors(page);
		await launchMission(page, 2);
		await seed(page, {
			rolls: [[1, 1]],
			ownership: [{ player: 1, tile: 2 }],
		});
		await clickRoll(page);
		// Venus base rent 10 CR: payer 1500 → 1490, owner 1500 → 1510.
		await expect(standing(page, 0)).toHaveAttribute("data-credits", "1490");
		await expect(standing(page, 1)).toHaveAttribute("data-credits", "1510");
		await expect(tile(page, 2)).toHaveAttribute("data-owner", "1");
		await expect(page.locator('[data-dialog="buy"]')).toHaveCount(0);
		await expect(
			page.locator("[data-log-line]", { hasText: /rent transferred/ }).first(),
		).toBeVisible();
		expect(errors).toEqual([]);
	});

	test("Upgrade prompt builds Outposts and crowns the Starbase", async ({ page }) => {
		const errors = trackErrors(page);
		await launchMission(page, 2);
		// Own the Inner Rock pair with 3 outposts on Venus → Starbase unlocked.
		await seed(page, {
			rolls: [[1, 1]],
			position: { player: 0, pos: 0 },
			ownership: [
				{ player: 0, tile: 1 },
				{ player: 0, tile: 2, outposts: 3 },
			],
		});
		await clickRoll(page);
		await expect(page.locator('[data-dialog="upgrade"]')).toBeVisible();
		await page.getByRole("button", { name: /RAISE STARBASE/ }).click();
		await expect(tile(page, 2)).toHaveAttribute("data-starbase", "1");
		// REV-1 regression: after the final build nothing is buildable — the
		// prompt must self-close (exit beat) and commit SKIP instead of
		// unmounting without one, which used to strand the match in
		// awaitingLandingAction (no END TURN, dead ROLL DICE).
		await expect(page.locator('[data-dialog="upgrade"]')).toHaveCount(0);
		await expect(page.getByRole("button", { name: /END TURN/i })).toBeVisible();
		await page.getByRole("button", { name: /END TURN/i }).click();
		// Hotseat handoff: player 1 can still roll — the match continues.
		await seed(page, { rolls: [[1, 2]] });
		await clickRoll(page);
		await expect(page.locator('[data-dialog="buy"]')).toBeVisible(); // Andromeda
		await page.getByRole("button", { name: /^PASS$/ }).click();
		// M7: resolve the opened orbital auction by dropping every seat so the
		// match lands back in a clean rolling phase.
		const auction = page.locator('[data-dialog="auction"]');
		await expect(auction).toBeVisible();
		await page.getByRole("button", { name: /^DROP OUT$/ }).click();
		await page.getByRole("button", { name: /LEAVE UNCLAIMED/i }).click();
		await expect(auction).toBeHidden();
		expect(errors).toEqual([]);
	});

	test("Galaxy Buy dialog shows the Warp Gate rent schedule (REV-2)", async ({ page }) => {
		const errors = trackErrors(page);
		await launchMission(page, 2);
		await seed(page, { rolls: [[2, 1]] }); // 0 → 3 Andromeda (Galaxy, 200 CR)
		await clickRoll(page);
		await expect(page.locator('[data-dialog="buy"]')).toBeVisible();
		// Galaxies advertise the GALAXY_RENT scaling by gates owned — never the
		// zeroed property tiers or a nonsensical PAIR RENT row.
		await expect(page.locator("[data-buy-gate-rent]")).toHaveAttribute(
			"data-buy-gate-rent",
			"25,50,100,200",
		);
		await expect(page.locator("[data-buy-gate-rent]")).toContainText("4→200");
		await expect(page.locator("[data-buy-price]")).toHaveText("200 CR");
		await expect(page.getByText("PAIR RENT")).toHaveCount(0);
		await page.getByRole("button", { name: /^BUY/ }).click();
		await expect(tile(page, 3)).toHaveAttribute("data-owner", "0");
		await expect(standing(page, 0)).toHaveAttribute("data-credits", "1300");
		expect(errors).toEqual([]);
	});

	test("outpost builds cost 25% and the prompt stays open for more", async ({ page }) => {
		const errors = trackErrors(page);
		await launchMission(page, 2);
		await seed(page, {
			rolls: [[1, 1]],
			ownership: [{ player: 0, tile: 2 }],
		});
		await clickRoll(page);
		await expect(page.locator('[data-dialog="upgrade"]')).toBeVisible();
		await page.getByRole("button", { name: /BUILD OUTPOST/ }).click();
		await expect(tile(page, 2)).toHaveAttribute("data-outposts", "1");
		// 1500 − 60 (purchase skipped — seam claim) − 15 (outpost) = 1485.
		await expect(standing(page, 0)).toHaveAttribute("data-credits", "1485");
		await page.getByRole("button", { name: /^DONE$/ }).click();
		await expect(page.locator('[data-dialog="upgrade"]')).toHaveCount(0);
		await page.getByRole("button", { name: /END TURN/i }).click();
		expect(errors).toEqual([]);
	});

	test("unaffordable rent opens liquidation; bankruptcy ends a 2-player match", async ({
		page,
	}) => {
		const errors = trackErrors(page);
		await launchMission(page, 2);
		await seed(page, {
			rolls: [[1, 1]],
			credits: { player: 0, credits: 5 },
			ownership: [{ player: 1, tile: 2 }],
		});
		await clickRoll(page);
		await expect(page.locator('[data-dialog="liquidation"]')).toBeVisible();
		await expect(page.locator("[data-liquidation-debt]")).toHaveAttribute(
			"data-liquidation-debt",
			"10",
		);
		await expect(page.locator("[data-liquidation-shortfall]")).toHaveAttribute(
			"data-liquidation-shortfall",
			"5",
		);
		await page.getByRole("button", { name: /DECLARE BANKRUPTCY/ }).click();
		// Victory debrief: player 1 stands alone; credits seized (5 CR).
		await expect(page.locator('[data-dialog="victory"]')).toBeVisible();
		await expect(page.locator('[data-dialog="victory"]')).toHaveAttribute("data-winner", "1");
		await expect(standing(page, 1)).toHaveAttribute("data-credits", "1505");
		await expect(standing(page, 0)).toHaveAttribute("data-bankrupt", "1");
		await page.getByRole("button", { name: /LAUNCH NEW MISSION/ }).click();
		await expect(page.getByRole("heading", { name: "SPACE MONOPOLY" })).toBeVisible();
		expect(errors).toEqual([]);
	});

	test("Mission Dispatch log scrolls and stages lines behind the arrival beat", async ({
		page,
	}) => {
		const errors = trackErrors(page);
		await launchMission(page, 2);
		await expect(page.locator("[data-dispatch-log]")).toBeVisible();
		await seed(page, { rolls: [[1, 1]] });
		await clickRoll(page);
		await expect(page.locator('[data-dialog="buy"]')).toBeVisible();
		// After the arrival beat the roll + docking dispatches are revealed.
		await expect(page.locator("[data-log-line]", { hasText: /rolls/ }).first()).toBeVisible();
		await expect(
			page.locator("[data-log-line]", { hasText: /docks at Venus/ }).first(),
		).toBeVisible();
		expect(errors).toEqual([]);
	});

	test("reduced motion settles the economy flow instantly", async ({ page }) => {
		const errors = trackErrors(page);
		await page.emulateMedia({ reducedMotion: "reduce" });
		await launchMission(page, 2);
		await seed(page, { rolls: [[1, 1]] });
		await clickRoll(page);
		await expect(page.locator('[data-dialog="buy"]')).toBeVisible();
		await page.getByRole("button", { name: /^BUY/ }).click();
		await expect(tile(page, 2)).toHaveAttribute("data-owner", "0");
		await expect(standing(page, 0)).toHaveAttribute("data-credits", "1440");
		expect(errors).toEqual([]);
	});
});
