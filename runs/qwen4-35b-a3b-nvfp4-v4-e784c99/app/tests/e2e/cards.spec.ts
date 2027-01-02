import { expect, type Page, test } from "@playwright/test";

/**
 * Milestone 3 E2E: the Interstellar Card decks (draw → 3D flip → commit),
 * Escape Thrusters Black Hole escape, Hostile Takeover prompts, and the
 * hotseat handoff banner — driven through the typed `window.__xspace`
 * seam (seeded rolls/decks) with web-first assertions only.
 */

type SeededRoll = readonly [number, number];

interface SeedOptions {
	rolls?: SeededRoll[];
	cards?: { deck: "anomaly" | "transmission"; ids: readonly string[] };
	thrusters?: { player: number; count: number };
	pos?: { player: number; pos: number };
	ownership?: ReadonlyArray<{ player: number; tile: number }>;
}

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

async function seed(page: Page, options: SeedOptions): Promise<void> {
	await page.evaluate(
		({ rolls, cards, thrusters, pos, ownership }) => {
			const seam = window.__xspace;
			if (!seam) throw new Error("window.__xspace test seam is missing");
			if (rolls) seam.seedRolls(rolls);
			if (cards) seam.seedCards(cards.deck, cards.ids);
			if (thrusters) seam.setThrusters(thrusters.player, thrusters.count);
			if (pos) seam.setPosition(pos.player, pos.pos);
			if (ownership) {
				for (const claim of ownership) {
					seam.setOwnership(claim.player, claim.tile, {
						ownerId: claim.player,
						mortgaged: false,
						outposts: 0,
						starbase: false,
					});
				}
			}
		},
		{
			rolls: options.rolls ?? null,
			cards: options.cards ?? null,
			thrusters: options.thrusters ?? null,
			pos: options.pos ?? null,
			ownership: options.ownership ?? null,
		},
	);
}

async function clickRoll(page: Page): Promise<void> {
	await page.getByRole("button", { name: /ROLL DICE/i }).click();
}

/** Waits for the card flip choreography to land on the revealed face. */
async function waitForCardFront(page: Page): Promise<void> {
	await expect(page.locator('[data-dialog="card"][data-card-phase="front"]')).toBeVisible();
}

test.describe("Space Monopoly — interstellar cards (M3)", () => {
	test("Cosmic Anomaly draws, flips, and moves the ship without chaining landings", async ({
		page,
	}) => {
		const errors = trackErrors(page);
		await launchMission(page, 2);
		// Tile 4 = Cosmic Anomaly. Roll 1+3 lands there; comet-ride advances 4.
		await seed(page, {
			rolls: [[1, 3]],
			cards: { deck: "anomaly", ids: ["comet-ride"] },
			pos: { player: 0, pos: 0 },
		});
		await clickRoll(page);

		const card = page.locator('[data-dialog="card"]');
		await expect(card).toBeVisible();
		await expect(card).toHaveAttribute("data-card-id", "comet-ride");
		await expect(card).toHaveAttribute("data-card-deck", "anomaly");
		await waitForCardFront(page);

		await page.getByRole("button", { name: /ACKNOWLEDGE/i }).click();
		// Card movement never opens buy/rent prompts; the turn stays open.
		await expect(page.locator('[data-dialog="buy"]')).toHaveCount(0);
		const state = await page.evaluate(() => window.__xspace?.getState());
		expect(state?.players[0]?.pos).toBe(8);
		expect(state?.phase).toBe("rolling");
		expect(state?.decks.anomaly.discard).toContain("comet-ride");
		expect(errors).toEqual([]);
	});

	test("Subspace Transmission keeps an Escape Thrusters card for later", async ({ page }) => {
		const errors = trackErrors(page);
		await launchMission(page, 2);
		// Tile 11 = Subspace Transmission; roll 1+1 from tile 9 lands there.
		await seed(page, {
			rolls: [[1, 1]],
			cards: { deck: "transmission", ids: ["escape-thrusters"] },
			pos: { player: 0, pos: 9 },
		});
		await clickRoll(page);

		const card = page.locator('[data-dialog="card"]');
		await expect(card).toBeVisible();
		await expect(card).toHaveAttribute("data-card-deck", "transmission");
		await expect(card).toHaveAttribute("data-card-id", "escape-thrusters");
		await waitForCardFront(page);
		await page.getByRole("button", { name: /ACKNOWLEDGE/i }).click();

		const state = await page.evaluate(() => window.__xspace?.getState());
		expect(state?.players[0]?.escapeThrusters).toBe(1);
		expect(state?.players[0]?.pos).toBe(11);
		// The standings chip surfaces the kept card.
		await expect(page.locator('[data-standing="0"] [data-thrusters="1"]')).toBeVisible();
		expect(errors).toEqual([]);
	});

	test("Gravity Surge captures at the Black Hole; kept thrusters fire free", async ({ page }) => {
		const errors = trackErrors(page);
		await launchMission(page, 2);
		await seed(page, {
			rolls: [[1, 3]],
			cards: { deck: "anomaly", ids: ["gravity-surge", "ion-drift"] },
			thrusters: { player: 0, count: 1 },
			pos: { player: 0, pos: 0 },
		});
		await clickRoll(page);
		await waitForCardFront(page);
		await page.getByRole("button", { name: /ACKNOWLEDGE/i }).click();

		// moveTo 14 still captures — the Black Hole prompt offers the escape.
		await expect(page.locator("[data-dialog], .cta-thruster").first()).toBeVisible();
		await expect(page.getByRole("button", { name: /FIRE THRUSTERS/i })).toBeVisible();
		await expect(page.getByRole("button", { name: /BURN .* FUEL/i })).toBeVisible();

		await page.getByRole("button", { name: /FIRE THRUSTERS/i }).click();
		// Free escape + the pending roll (1+3) moves 14 → 18 (anomaly tile).
		// The reshuffled deck draws ion-drift (+2) → tile 20, turn stays open.
		await waitForCardFront(page);
		await expect(page.locator('[data-dialog="card"]')).toHaveAttribute("data-card-id", "ion-drift");
		await page.getByRole("button", { name: /ACKNOWLEDGE/i }).click();

		const state = await page.evaluate(() => window.__xspace?.getState());
		expect(state?.players[0]?.pos).toBe(20);
		expect(state?.players[0]?.escapeThrusters).toBe(0);
		expect(state?.players[0]?.inBlackHole).toBe(false);
		expect(state?.phase).toBe("rolling");
		expect(errors).toEqual([]);
	});

	test("Hostile Takeover buys a rival sector at 2× base price", async ({ page }) => {
		const errors = trackErrors(page);
		await page.goto("/");
		await expect(page.getByRole("heading", { name: "SPACE MONOPOLY" })).toBeVisible();
		await page.getByRole("button", { name: /HOSTILE TAKEOVER/i }).click();
		await expect(page.getByRole("button", { name: /HOSTILE TAKEOVER/i })).toHaveAttribute(
			"aria-pressed",
			"true",
		);
		await page.getByRole("button", { name: /LAUNCH MISSION/i }).click();
		await expect(page.locator('[data-tile="0"]')).toBeVisible();
		// Tile 2 (Venus, base 60) belongs to the rival; roll 1+1 from tile 0.
		await seed(page, {
			rolls: [[1, 1]],
			pos: { player: 0, pos: 0 },
			ownership: [{ player: 1, tile: 2 }],
		});
		await clickRoll(page);

		const takeover = page.locator('[data-dialog="takeover"]');
		await expect(takeover).toBeVisible();
		await expect(takeover).toContainText("120 CR");
		await page.getByRole("button", { name: /TAKE OVER/i }).click();

		const state = await page.evaluate(() => window.__xspace?.getState());
		expect(state?.ownership[2]?.ownerId).toBe(0);
		expect(state?.players[0]?.credits).toBe(1500 - 120);
		expect(state?.players[1]?.credits).toBe(1500 + 120);
		expect(errors).toEqual([]);
	});

	test("Declining a takeover falls back to normal rent", async ({ page }) => {
		const errors = trackErrors(page);
		await page.goto("/");
		await expect(page.getByRole("heading", { name: "SPACE MONOPOLY" })).toBeVisible();
		await page.getByRole("button", { name: /HOSTILE TAKEOVER/i }).click();
		await page.getByRole("button", { name: /LAUNCH MISSION/i }).click();
		await expect(page.locator('[data-tile="0"]')).toBeVisible();
		await seed(page, {
			rolls: [[1, 1]],
			pos: { player: 0, pos: 0 },
			ownership: [{ player: 1, tile: 2 }],
		});
		await clickRoll(page);

		await expect(page.locator('[data-dialog="takeover"]')).toBeVisible();
		await page.getByRole("button", { name: /DECLINE/i }).click();

		const state = await page.evaluate(() => window.__xspace?.getState());
		// Venus base rent 10 (no pair bonus) transfers to the rival.
		expect(state?.ownership[2]?.ownerId).toBe(1);
		expect(state?.players[0]?.credits).toBe(1500 - 10);
		expect(state?.players[1]?.credits).toBe(1500 + 10);
		expect(errors).toEqual([]);
	});

	test("the handoff banner announces the next commander and retires", async ({ page }) => {
		const errors = trackErrors(page);
		await launchMission(page, 2);
		await seed(page, { rolls: [[1, 1]], pos: { player: 0, pos: 0 } });
		await clickRoll(page);
		// Landing on Venus (unclaimed) opens the Buy prompt; pass it first.
		await expect(page.locator('[data-dialog="buy"]')).toBeVisible();
		await page.getByRole("button", { name: /^PASS$/ }).click();
		// M7: the pass opens an orbital auction — drop every seat out so the
		// handoff below sees a clean rolling phase.
		const auction = page.locator('[data-dialog="auction"]');
		await expect(auction).toBeVisible();
		await page.getByRole("button", { name: /^DROP OUT$/ }).click();
		await page.getByRole("button", { name: /LEAVE UNCLAIMED/i }).click();
		await expect(auction).toBeHidden();
		await page.getByRole("button", { name: /END TURN/i }).click();

		const banner = page.locator("[data-handoff]");
		await expect(banner).toBeVisible();
		await expect(banner).toHaveAttribute("data-handoff-player", "1");
		await expect(banner).toContainText("CASSINI-2");
		// Auto-dismiss: the banner clears itself after the hold beat.
		await expect(banner).toBeHidden({ timeout: 4000 });
		expect(errors).toEqual([]);
	});
});
