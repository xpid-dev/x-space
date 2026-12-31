/**
 * Milestone 1 E2E: movement, wrap-around + Earth flyby grant, wormhole
 * warps, and the Black Hole escape rules — driven through the real UI with
 * deterministic `?seed=<n>` dice streams (never patched globals).
 *
 * Scenario seeds were discovered by replaying the REAL engine with
 * mulberry32 (.harness/scratch/find-seeds.ts), so every assertion below is
 * exact. Reduced-motion emulation collapses the choreography to instant
 * settles; one dedicated test exercises the full-motion lifecycle.
 */
import { expect, type Page, test } from "@playwright/test";

/** Fixture that fails any test on unexpected console or page errors. */
const testWithErrors = test.extend<{ pageErrors: string[] }>({
	pageErrors: async ({ page }, use) => {
		const errors: string[] = [];
		const onPageError = (err: Error): void => {
			errors.push(err.message);
		};
		const onConsole = (msg: { type: () => string; text: () => string }): void => {
			if (msg.type() === "error") errors.push(msg.text());
		};
		page.on("pageerror", onPageError);
		page.on("console", onConsole);
		await use(errors);
		page.off("pageerror", onPageError);
		page.off("console", onConsole);
		expect(errors, `unexpected console/page errors:\n${errors.join("\n")}`).toEqual([]);
	},
});

const token = (page: Page, player: number) => page.locator(`[data-token-player="${player}"]`);
const chip = (page: Page, player: number) => page.locator(`[data-player-id="${player}"]`);

/** Launch a 2-seat match with the dice RNG pinned to `seed`. */
async function launchMatch(page: Page, seed: number): Promise<void> {
	await page.goto(`/?seed=${String(seed)}`);
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.getByTestId("board-screen")).toBeVisible();
	await expect(page.getByTestId("board")).toHaveAttribute("data-animating", "false");
}

async function roll(page: Page): Promise<void> {
	await page.getByRole("button", { name: "ROLL DICE" }).click();
}

async function endTurn(page: Page): Promise<void> {
	await page.getByRole("button", { name: "END TURN" }).click();
}

/** Wait until the choreography director reports a settled board. */
async function expectSettled(page: Page): Promise<void> {
	await expect(page.getByTestId("board")).toHaveAttribute("data-animating", "false");
}

/**
 * Shared Black Hole prologue (engine-verified for the seeds below):
 * P1 rolls plain, P2 rolls free, P1 rolls exactly 14 -> captured at space 14,
 * both players end their turns, so P1 opens the first trapped turn.
 */
async function captureBlackHole(page: Page, seed: number): Promise<void> {
	await launchMatch(page, seed);
	await roll(page);
	await expectSettled(page);
	await endTurn(page);
	await roll(page);
	await expectSettled(page);
	await endTurn(page);
	await roll(page);
	await expectSettled(page);
	// P1 is caught in the Black Hole at Sector 14.
	await expect(token(page, 0)).toHaveAttribute("data-space-index", "14");
	await expect(token(page, 0)).toHaveAttribute("data-trapped", "true");
	await expect(page.getByTestId("command-deck")).toHaveAttribute("data-phase", "await-end");
	await expect(chip(page, 0)).toContainText("EH LOCK");
	await endTurn(page);
	await roll(page);
	await expectSettled(page);
	await endTurn(page);
}

testWithErrors.describe("movement scenarios (reduced motion settles instantly)", () => {
	test.use({ reducedMotion: "reduce" });

	testWithErrors("A: first roll chartes the active ship to the rolled sector", async ({ page }) => {
		// Seed 1: P1 opens with a plain 5 — no warp, no grant.
		await launchMatch(page, 1);
		await roll(page);
		await expectSettled(page);
		await expect(token(page, 0)).toHaveAttribute("data-space-index", "5");
		await expect(token(page, 0)).toHaveAttribute("data-trapped", "false");
		await expect(chip(page, 0)).toHaveAttribute("data-pos", "5");
		await expect(chip(page, 0)).toHaveAttribute("data-credits", "1500");
		await expect(page.getByTestId("dice-total")).toContainText("5");
		await expect(page.getByTestId("command-deck")).toHaveAttribute("data-phase", "await-end");
	});

	testWithErrors("B: wrap-around past Earth pays the +200 CR mission grant", async ({ page }) => {
		// Seed 26: P1's third roll crosses Space 0 and lands on Sector 01.
		await launchMatch(page, 26);
		await roll(page);
		await expectSettled(page);
		await endTurn(page);
		await roll(page);
		await expectSettled(page);
		await endTurn(page);
		await roll(page);
		await expectSettled(page);
		await endTurn(page);
		await roll(page);
		await expectSettled(page);
		await endTurn(page);
		await roll(page);
		await expectSettled(page);
		await expect(token(page, 0)).toHaveAttribute("data-space-index", "1");
		await expect(chip(page, 0)).toHaveAttribute("data-credits", "1700");
		await expect(page.getByTestId("active-credits")).toContainText("1,700 CR");
		await expect(page.getByText("Earth flyby: +200 CR mission grant credited")).toBeVisible();
	});

	testWithErrors(
		"C: Wormhole Alpha (07) warps the ship to Beta (21) with no grant",
		async ({ page }) => {
			// Seed 2: P1's first roll totals 7 -> lands on Wormhole Alpha.
			await launchMatch(page, 2);
			await roll(page);
			await expectSettled(page);
			await expect(token(page, 0)).toHaveAttribute("data-space-index", "21");
			await expect(chip(page, 0)).toHaveAttribute("data-credits", "1500");
			await expect(page.getByText(/warped via Wormhole Alpha → Sector 21/)).toBeVisible();
		},
	);

	testWithErrors(
		"D: Wormhole Beta (21) warps to Alpha (07) crossing Earth for +200 CR",
		async ({ page }) => {
			// Seed 64: P1's second roll lands exactly on 21 -> warp + grant.
			await launchMatch(page, 64);
			await roll(page);
			await expectSettled(page);
			await endTurn(page);
			await roll(page);
			await expectSettled(page);
			await endTurn(page);
			await roll(page);
			await expectSettled(page);
			await expect(token(page, 0)).toHaveAttribute("data-space-index", "7");
			await expect(chip(page, 0)).toHaveAttribute("data-credits", "1700");
			await expect(page.getByText(/warped via Wormhole Beta → Sector 07/)).toBeVisible();
		},
	);

	testWithErrors("E: trapped ship burns 50 CR fuel to escape the Black Hole", async ({ page }) => {
		// Seed 3: first trapped roll is non-doubles -> choice -> burn fuel.
		await captureBlackHole(page, 3);
		await roll(page);
		await expectSettled(page);
		await expect(page.getByTestId("command-deck")).toHaveAttribute(
			"data-phase",
			"blackhole-choice",
		);
		await page.getByRole("button", { name: "BURN 50 CR FUEL" }).click();
		await expectSettled(page);
		await expect(token(page, 0)).toHaveAttribute("data-space-index", "20");
		await expect(token(page, 0)).toHaveAttribute("data-trapped", "false");
		await expect(chip(page, 0)).toHaveAttribute("data-credits", "1450");
		await expect(page.getByTestId("command-deck")).toHaveAttribute("data-phase", "await-end");
		await expect(page.getByText(/escaped under thruster burn/)).toBeVisible();
	});

	testWithErrors(
		"F: doubles break the event horizon and free the ship immediately",
		async ({ page }) => {
			// Seed 94: first trapped roll is doubles -> escape + move, no choice.
			await captureBlackHole(page, 94);
			await roll(page);
			await expectSettled(page);
			await expect(page.getByTestId("command-deck")).toHaveAttribute("data-phase", "await-end");
			await expect(page.getByRole("button", { name: "BURN 50 CR FUEL" })).toHaveCount(0);
			await expect(token(page, 0)).toHaveAttribute("data-space-index", "20");
			await expect(token(page, 0)).toHaveAttribute("data-trapped", "false");
			await expect(chip(page, 0)).toHaveAttribute("data-credits", "1500");
			await expect(page.getByText(/broke the event horizon on doubles/)).toBeVisible();
		},
	);

	testWithErrors(
		"G: holding orbit twice, the third trapped turn auto-pays fuel",
		async ({ page }) => {
			// Seed 101: trapped turns 1-2 hold orbit; turn 3 auto-burns 50 CR.
			await captureBlackHole(page, 101);
			await roll(page);
			await expectSettled(page);
			await page.getByRole("button", { name: "HOLD ORBIT" }).click();
			await expectSettled(page);
			await roll(page);
			await expectSettled(page);
			await endTurn(page);
			await roll(page);
			await expectSettled(page);
			await page.getByRole("button", { name: "HOLD ORBIT" }).click();
			await expectSettled(page);
			await roll(page);
			await expectSettled(page);
			await endTurn(page);
			// Trapped turn 3: auto-pay fires without a choice phase.
			await roll(page);
			await expectSettled(page);
			await expect(token(page, 0)).toHaveAttribute("data-space-index", "18");
			await expect(token(page, 0)).toHaveAttribute("data-trapped", "false");
			await expect(chip(page, 0)).toHaveAttribute("data-credits", "1450");
			await expect(page.getByText(/Thruster fuel burned: −50 CR/)).toBeVisible();
		},
	);
});

testWithErrors(
	"full motion: dice tumble, board locks, then the ship settles on target",
	async ({ page }) => {
		// Seed 3: P1's first roll lands on Sector 06 (six readable hops).
		await launchMatch(page, 3);
		await page.getByRole("button", { name: "ROLL DICE" }).click();
		// The director takes the board while dice tumble and the ship flies.
		await expect(page.getByTestId("board")).toHaveAttribute("data-animating", "true");
		await expect(page.locator(".dice-tumbler.tumbling")).toHaveCount(2);
		await expectSettled(page);
		await expect(token(page, 0)).toHaveAttribute("data-space-index", "6");
		await expect(page.getByTestId("dice-total")).toContainText("6");
	},
);
