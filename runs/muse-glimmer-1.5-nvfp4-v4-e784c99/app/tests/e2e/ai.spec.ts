import { expect, type Page, test } from "@playwright/test";

test.use({ reducedMotion: "reduce" });

async function trackErrors(page: Page): Promise<string[]> {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function savedState(page: Page): Promise<Record<string, unknown> | null> {
	return page.evaluate(() => {
		const raw = window.localStorage.getItem("x-space:save:v1");
		return raw ? (JSON.parse(raw) as { state: Record<string, unknown> }).state : null;
	});
}

test("AI seat setup shows profiles and the AI takes a real turn", async ({ page }) => {
	const errors = await trackErrors(page);
	await page.goto("/?dice=1,2,1,1,3,2,1,1");
	await expect(page.getByTestId("seat-controller-0-human")).toHaveAttribute("aria-pressed", "true");
	await page.getByTestId("seat-controller-0").click();
	await expect(page.getByTestId("seat-controller-0")).toHaveAttribute("aria-pressed", "true");
	await expect(page.getByTestId("seat-profile-0-conservative")).toBeVisible();
	await page.getByTestId("seat-profile-0-aggressive").click();
	await expect(page.getByTestId("seat-profile-0-aggressive")).toHaveAttribute(
		"aria-pressed",
		"true",
	);
	// Seat 1 stays human: its profile choices stay hidden.
	await expect(page.getByTestId("seat-profile-1-aggressive")).toBeHidden();

	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	// Seat 0 is AI: it rolls (1+2 -> Andromeda) and hands over without input.
	await expect(page.getByRole("button", { name: "ROLL DICE" })).toBeVisible({ timeout: 10000 });
	const state = await savedState(page);
	expect(state?.currentPlayerIndex).toBe(1);
	const players = state?.players as { controller: string; aiProfile: string | null }[];
	expect(players[0]).toMatchObject({ controller: "ai", aiProfile: "aggressive" });
	expect(players[1]).toMatchObject({ controller: "human", aiProfile: null });
	expect(errors).toEqual([]);
});

test("All-AI spectator match advances past seat 0 without human input", async ({ page }) => {
	const errors = await trackErrors(page);
	const dice = Array.from({ length: 24 }, () => "1,2").join(",");
	await page.goto(`/?dice=${dice}`);
	await page.getByTestId("all-ai").click();
	await expect(page.getByTestId("seat-profile-0-conservative")).toBeVisible();
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect
		.poll(async () => (await savedState(page))?.round ?? 0, { timeout: 15000 })
		.toBeGreaterThanOrEqual(2);
	expect(errors).toEqual([]);
});

test("AI Speed toggle persists across reload", async ({ page }) => {
	const errors = await trackErrors(page);
	await page.goto("/?dice=1,1");
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.locator("[data-animating]")).toHaveAttribute("data-animating", "false");
	const toggle = page.getByTestId("ai-speed-toggle");
	await expect(toggle).toContainText("AI: NORMAL");
	await toggle.click();
	await expect(toggle).toContainText("AI: FAST");
	await expect(toggle).toHaveAttribute("aria-pressed", "true");
	await page.reload();
	await expect(page.getByTestId("resume-game")).toBeVisible();
	await page.getByTestId("resume-game").click();
	await expect(page.getByTestId("ai-speed-toggle")).toContainText("AI: FAST");
	expect(await page.evaluate(() => window.localStorage.getItem("x-space:ai-speed:v1"))).toBe(
		"fast",
	);
	expect(errors).toEqual([]);
});

test("legacy v1 save resumes as Human seats and rewrites to v3", async ({ page }) => {
	const errors = await trackErrors(page);
	await page.goto("/?dice=2,3,1,1");
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.locator("[data-animating]")).toHaveAttribute("data-animating", "false");
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await expect(page.locator("[data-animating]")).toHaveAttribute("data-animating", "false");
	if (
		await page
			.getByTestId("pass-property")
			.isVisible()
			.catch(() => false)
	) {
		await page.getByTestId("pass-property").click();
		// Passing now opens an Orbital Auction: drop out until it closes.
		while (
			await page
				.getByTestId("auction-drop")
				.isVisible()
				.catch(() => false)
		) {
			await page.getByTestId("auction-drop").click();
		}
	}
	await expect(page.locator('[data-index="5"] [data-player="p0"]')).toHaveCount(1);
	// Rewrite the live save as a legacy v1 envelope (no controller fields).
	await page.evaluate(() => {
		const envelope = JSON.parse(window.localStorage.getItem("x-space:save:v1") ?? "null") as {
			version: number;
			state: { players: Record<string, unknown>[] };
		};
		envelope.version = 1;
		envelope.state.players = envelope.state.players.map(({ controller, aiProfile, ...rest }) => {
			void controller;
			void aiProfile;
			return rest;
		});
		window.localStorage.setItem("x-space:save:v1", JSON.stringify(envelope));
	});
	await page.reload();
	await expect(page.getByTestId("resume-game")).toBeVisible();
	await page.getByTestId("resume-game").click();
	await expect(page.locator('[data-index="5"] [data-player="p0"]')).toHaveCount(1);
	const saved = await page.evaluate(
		() =>
			JSON.parse(window.localStorage.getItem("x-space:save:v1") ?? "null") as {
				version: number;
				state: { players: { controller: string; aiProfile: unknown }[] };
			},
	);
	expect(saved.version).toBe(3);
	expect(saved.state.players.every((p) => p.controller === "human" && p.aiProfile === null)).toBe(
		true,
	);
	expect(errors).toEqual([]);
});

test.describe("mid-turn reset (motion on)", () => {
	test.use({ reducedMotion: "no-preference" });

	test("NEW GAME mid-AI-turn returns to Setup with no orphaned beats", async ({ page }) => {
		const errors = await trackErrors(page);
		await page.goto("/?dice=1,2,1,1,3,2,1,1");
		await page.getByTestId("all-ai").click();
		await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
		await expect(page.locator("[data-animating]")).toBeVisible();
		// The AI loop is live (600ms beats); NEW GAME must always be clickable.
		await page.getByRole("button", { name: "NEW GAME" }).click();
		await expect(page.getByRole("button", { name: "LAUNCH MISSION" })).toBeVisible();
		// No orphaned AI beat may resurrect the board or rewrite a save:
		// wait past one Normal beat (600ms), then re-assert Setup state.
		const started = Date.now();
		await expect
			.poll(() => Date.now() - started, { timeout: 3000, intervals: [200] })
			.toBeGreaterThanOrEqual(1200);
		await expect(page.getByRole("button", { name: "LAUNCH MISSION" })).toBeVisible();
		expect(await page.evaluate(() => window.localStorage.getItem("x-space:save:v1"))).toBeNull();
		expect(errors).toEqual([]);
	});
});

test.describe("help during an AI turn (motion on)", () => {
	test.use({ reducedMotion: "no-preference" });

	test("AI turn pauses on Help and resumes after BACK", async ({ page }) => {
		const errors = await trackErrors(page);
		await page.goto("/?dice=1,2,1,1,3,2,1,1");
		await page.getByTestId("all-ai").click();
		await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
		// Open Help within the first 600ms beat, before the AI dispatches.
		await page.getByRole("button", { name: "HELP" }).click();
		await expect(page.getByText("HOW TO PLAY")).toBeVisible();
		// Past two beats the AI must still hold seat 0: paused, not dead.
		const started = Date.now();
		await expect
			.poll(() => Date.now() - started, { timeout: 3000, intervals: [200] })
			.toBeGreaterThanOrEqual(1300);
		expect((await savedState(page))?.currentPlayerIndex).toBe(0);
		await page.getByTestId("help-back").click();
		// On return the driver resumes and hands over without human input.
		await expect
			.poll(async () => (await savedState(page))?.currentPlayerIndex, { timeout: 15000 })
			.toBe(1);
		expect(errors).toEqual([]);
	});
});
