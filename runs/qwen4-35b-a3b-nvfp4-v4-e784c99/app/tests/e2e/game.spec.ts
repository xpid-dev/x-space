import { expect, type Page, test } from "@playwright/test";

/**
 * Milestone 1 E2E: movement, wrap-around, wormholes, and Black Hole behavior
 * against the built preview — starting from the Setup screen, asserting
 * settled token positions via the typed `window.__xspace` seam + data-*
 * attributes. No blind sleeps: web-first retrying assertions only.
 */

type SeededRoll = readonly [number, number];

interface SeedOptions {
	rolls?: SeededRoll[];
	setup?: { player: number; pos: number };
}

function trackErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launchMission(page: Page, crew: 2 | 3 | 4 = 4): Promise<void> {
	await page.goto("/");
	await expect(page.getByRole("heading", { name: "SPACE MONOPOLY" })).toBeVisible();
	if (crew !== 2) {
		await page.getByRole("button", { name: `${crew} PLAYERS` }).click();
	}
	await page.getByRole("button", { name: /LAUNCH MISSION/i }).click();
	await expect(page.locator('[data-tile="0"]')).toBeVisible();
	await expect(page.locator(".ship")).toHaveCount(crew);
}

async function seed(page: Page, options: SeedOptions): Promise<void> {
	await page.evaluate(
		({ rolls, setup }) => {
			const seam = window.__xspace;
			if (!seam) throw new Error("window.__xspace test seam is missing");
			if (rolls) seam.seedRolls(rolls);
			if (setup) seam.setPosition(setup.player, setup.pos);
		},
		{ rolls: options.rolls ?? null, setup: options.setup ?? null },
	);
}

function ship(page: Page, playerId: number) {
	return page.locator(`.ship[data-player="${playerId}"]`);
}

function standing(page: Page, playerId: number) {
	return page.locator(`[data-standing="${playerId}"]`);
}

async function clickRoll(page: Page): Promise<void> {
	await page.getByRole("button", { name: /ROLL DICE/i }).click();
}

async function clickEndTurn(page: Page): Promise<void> {
	await page.getByRole("button", { name: /END TURN/i }).click();
}

/**
 * M2: seeded rolls that land on unclaimed sectors open the Buy/Pass dialog.
 * Deterministic flows dismiss it explicitly with PASS so the turn contract
 * (END TURN stays manual) keeps working.
 *
 * M7: PASS on an unclaimed sector now opens an Orbital Auction when ≥2 seats
 * are solvent. These flows keep their tile-unclaimed contract by dropping
 * every seat out of the ladder — the spec's all-pass path.
 */
async function passBuyPrompt(page: Page): Promise<void> {
	await expect(page.locator('[data-dialog="buy"]')).toBeVisible();
	await page.getByRole("button", { name: /^PASS$/ }).click();
	const auction = page.locator('[data-dialog="auction"]');
	await expect(auction).toBeVisible();
	// Lander heads the order: first drop, then the sole remaining seat drops
	// out of the ladder ("DROP OUT — LEAVE UNCLAIMED").
	await page.getByRole("button", { name: /^DROP OUT$/ }).click();
	await page.getByRole("button", { name: /LEAVE UNCLAIMED/i }).click();
	await expect(auction).toBeHidden();
}

test.describe("Space Monopoly — movement POC", () => {
	test("setup screen is the entry; launching seats the fleet at Earth", async ({ page }) => {
		const errors = trackErrors(page);
		await launchMission(page, 4);
		for (let id = 0; id < 4; id += 1) {
			await expect(ship(page, id)).toHaveAttribute("data-pos", "0");
			await expect(standing(page, id)).toHaveAttribute("data-credits", "1500");
		}
		expect(errors).toEqual([]);
	});

	test("wraps 26 → 3 past Earth and collects the +200 CR mission grant", async ({ page }) => {
		const errors = trackErrors(page);
		await launchMission(page, 2);
		await seed(page, { rolls: [[3, 2]], setup: { player: 0, pos: 26 } });
		await clickRoll(page);
		await expect(ship(page, 0)).toHaveAttribute("data-pos", "3");
		await expect(standing(page, 0)).toHaveAttribute("data-credits", "1700");
		expect(errors).toEqual([]);
	});

	test("Wormhole Alpha warps 7 → 21 with no Earth grant", async ({ page }) => {
		const errors = trackErrors(page);
		await launchMission(page, 2);
		await seed(page, { rolls: [[2, 2]], setup: { player: 0, pos: 3 } });
		await clickRoll(page);
		await expect(ship(page, 0)).toHaveAttribute("data-pos", "21");
		await expect(standing(page, 0)).toHaveAttribute("data-credits", "1500");
		expect(errors).toEqual([]);
	});

	test("Wormhole Beta warps 21 → 7 crossing Earth for the +200 CR grant", async ({ page }) => {
		const errors = trackErrors(page);
		await launchMission(page, 2);
		await seed(page, { rolls: [[2, 2]], setup: { player: 0, pos: 17 } });
		await clickRoll(page);
		await expect(ship(page, 0)).toHaveAttribute("data-pos", "7");
		await expect(standing(page, 0)).toHaveAttribute("data-credits", "1700");
		expect(errors).toEqual([]);
	});

	test("Black Hole traps on landing; doubles ignition escapes and moves", async ({ page }) => {
		const errors = trackErrors(page);
		await launchMission(page, 2);

		// Player 0 lands on 14 → captured.
		await seed(page, { rolls: [[2, 2]], setup: { player: 0, pos: 10 } });
		await clickRoll(page);
		await expect(ship(page, 0)).toHaveAttribute("data-pos", "14");
		await expect(page.getByText(/EVENT HORIZON · TURN/)).toBeVisible();

		// Hotseat handoff: player 1 takes a harmless turn (lands on Andromeda →
		// Buy prompt, dismissed with PASS), then player 0 rolls again.
		await clickEndTurn(page);
		await seed(page, { rolls: [[1, 2]] });
		await clickRoll(page);
		await expect(ship(page, 1)).toHaveAttribute("data-pos", "3");
		await passBuyPrompt(page);
		await clickEndTurn(page);

		// Trapped turn: doubles (3+3) frees the ship and moves it 6 → 20.
		await seed(page, { rolls: [[3, 3]] });
		await clickRoll(page);
		await expect(ship(page, 0)).toHaveAttribute("data-pos", "20");
		await expect(page.getByText(/EVENT HORIZON · TURN/)).toHaveCount(0);
		expect(errors).toEqual([]);
	});

	test("Black Hole fuel escape burns 50 CR and breaks orbit", async ({ page }) => {
		const errors = trackErrors(page);
		await launchMission(page, 2);

		// Capture player 0 at 14.
		await seed(page, { rolls: [[4, 2]], setup: { player: 0, pos: 8 } });
		await clickRoll(page);
		await expect(ship(page, 0)).toHaveAttribute("data-pos", "14");

		await clickEndTurn(page);
		await seed(page, { rolls: [[1, 2]] });
		await clickRoll(page);
		// Player 1 docks at Andromeda (3) → Buy prompt, dismissed with PASS.
		await passBuyPrompt(page);
		await clickEndTurn(page);

		// Non-doubles trapped roll → escape decision opens.
		await seed(page, { rolls: [[2, 3]] });
		await clickRoll(page);
		const fuelButton = page.getByRole("button", { name: /BURN 50 CR FUEL/i });
		await expect(fuelButton).toBeVisible();
		await fuelButton.click();

		// Fuel burn moves the ship by the pending roll (14 + 5 = 19) and costs 50 CR.
		await expect(ship(page, 0)).toHaveAttribute("data-pos", "19");
		await expect(standing(page, 0)).toHaveAttribute("data-credits", "1450");
		expect(errors).toEqual([]);
	});

	test("every tile stays fully labeled with legible type (QA-1 regression)", async ({ page }) => {
		const errors = trackErrors(page);
		await launchMission(page, 4);
		await expect(page.locator(".tile")).toHaveCount(28);
		// Emblem + price/readout row must render on every tile at every viewport
		// (the old compact tier dropped them on phone-width cells).
		await expect(page.locator(".tile-emblem")).toHaveCount(28);
		await expect(page.locator(".tile-readout")).toHaveCount(28);
		const minFont = (selector: string) =>
			page
				.$$eval(selector, (els) => els.map((el) => parseFloat(getComputedStyle(el).fontSize)))
				.then((sizes) => Math.min(...sizes));
		// Legibility floors: phone design targets ~8.7px names / ~7.7px readouts;
		// desktop clears these trivially.
		expect(await minFont(".tile-name")).toBeGreaterThanOrEqual(7.5);
		expect(await minFont(".tile-readout")).toBeGreaterThanOrEqual(7);
		// Spot-check label copy: prices, wormhole targets, compact aliases.
		await expect(page.locator('[data-tile="15"] .tile-readout')).toHaveText("220 CR");
		await expect(page.locator('[data-tile="7"] .tile-readout')).toHaveText("WARP → 21");
		await expect(page.locator('[data-tile="7"] .tile-name')).toHaveText("WORMHOLE α");
		expect(errors).toEqual([]);
	});

	test("settled dice stay visible on non-identity faces (QA-1 regression)", async ({ page }) => {
		const errors = trackErrors(page);
		await launchMission(page, 2);
		// 3+5 settle at ±90° rotations; the .locked drop-shadow filter used to
		// sit on the preserve-3d cube and flatten the 3D context, collapsing
		// those cubes to zero projected size (invisible dice on ~89% of rolls).
		// The glow now rides the 2D slot instead.
		await seed(page, { rolls: [[3, 5]] });
		await clickRoll(page);
		await expect(page.locator(".total-badge")).toBeVisible();
		await page.waitForFunction(() => window.__xspace?.isBusy() === false);
		const faces = await page.$$eval(".cube", (cubes) =>
			cubes.map((cube) => {
				let w = 0;
				let h = 0;
				for (const face of cube.querySelectorAll(".face")) {
					const r = face.getBoundingClientRect();
					w = Math.max(w, r.width);
					h = Math.max(h, r.height);
				}
				return { w, h };
			}),
		);
		expect(faces).toHaveLength(2);
		for (const face of faces) {
			expect(face.w).toBeGreaterThan(10);
			expect(face.h).toBeGreaterThan(10);
		}
		expect(errors).toEqual([]);
	});

	test("reduced motion collapses the choreography to instant settled moves", async ({ page }) => {
		const errors = trackErrors(page);
		await page.emulateMedia({ reducedMotion: "reduce" });
		await launchMission(page, 2);
		await seed(page, { rolls: [[3, 2]], setup: { player: 0, pos: 26 } });
		await clickRoll(page);
		await expect(ship(page, 0)).toHaveAttribute("data-pos", "3");
		await expect(standing(page, 0)).toHaveAttribute("data-credits", "1700");
		expect(errors).toEqual([]);
	});
});
