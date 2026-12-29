import { expect, type Page, test } from "@playwright/test";

function watchErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function startMatch(
	page: Page,
	dice: string,
	controllers: ("human" | "ai")[],
	profiles: (string | null)[] = [],
) {
	await page.goto(`/?dice=${dice}&deck=no-shuffle`);
	await expect(page.getByTestId("start-match")).toBeVisible();
	await page.getByTestId("player-name-0").fill("Ada");
	await page.getByTestId("player-name-1").fill("Bo");
	for (const [i, controller] of controllers.entries()) {
		if (controller === "ai") {
			await page.getByTestId(`controller-${i}-ai`).click();
			const profile = profiles[i];
			if (profile) await page.getByTestId(`profile-${i}-${profile}`).click();
		}
	}
	await page.getByTestId("start-match").click();
	await expect(page.getByTestId("board")).toBeVisible();
}

test("setup: seats default to Human and AI seats expose two profiles", async ({ page }) => {
	const errors = watchErrors(page);
	await page.goto("/");
	await expect(page.getByTestId("controller-0-human")).toHaveAttribute("aria-pressed", "true");
	await page.getByTestId("controller-0-ai").click();
	await expect(page.getByTestId("profile-0-conservative")).toBeVisible();
	await expect(page.getByTestId("profile-0-aggressive")).toBeVisible();
	await page.getByTestId("profile-0-aggressive").click();
	await expect(page.getByTestId("profile-0-aggressive")).toHaveAttribute("aria-pressed", "true");
	await page.getByTestId("controller-0-human").click();
	await expect(page.getByTestId("profile-0-conservative")).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("human vs AI: the AI pilot takes a full scripted turn on its own", async ({ page }) => {
	const errors = watchErrors(page);
	// Human 1+1 -> Venus (pass); AI 1+2 -> Andromeda, buys, ends turn.
	await startMatch(page, "1,1,1,2", ["human", "ai"], [null, "aggressive"]);
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("buy-dialog")).toBeVisible();
	await page.getByTestId("pass-property").click();
	await page.getByTestId("end-turn").click();
	await expect(page.getByTestId("hud-status")).toContainText("AI Pilot Bo is thinking");
	await expect(page.getByTestId("hud-ai-badge")).toContainText("Aggressive");
	await expect(page.getByTestId("roll-dice")).toBeDisabled();
	await expect(page.getByTestId("turn-banner")).toContainText("Ada", { timeout: 10_000 });
	await expect(page.getByTestId("buy-dialog")).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("AI speed toggle persists across reload", async ({ page }) => {
	const errors = watchErrors(page);
	await startMatch(page, "1,1", ["human", "ai"]);
	await page.getByTestId("ai-speed-fast").click();
	await expect(page.getByTestId("ai-speed-fast")).toHaveAttribute("aria-pressed", "true");
	await page.reload();
	await page.getByTestId("resume-game").click();
	await expect(page.getByTestId("ai-speed-fast")).toHaveAttribute("aria-pressed", "true");
	expect(errors).toEqual([]);
});

test("All-AI spectator match advances without human input; reload mid-turn is clean", async ({
	page,
}) => {
	const errors = watchErrors(page);
	const dice = Array.from({ length: 20 }, () => "1,2").join(",");
	await startMatch(page, dice, ["ai", "ai"], ["conservative", "aggressive"]);
	await expect(page.getByTestId("activity-log")).toContainText("rolled", { timeout: 10_000 });
	await page.reload();
	await expect(page.getByTestId("resume-prompt")).toBeVisible();
	await page.getByTestId("start-new-game").click();
	await expect(page.getByTestId("start-match")).toBeVisible();
	expect(errors).toEqual([]);
});
