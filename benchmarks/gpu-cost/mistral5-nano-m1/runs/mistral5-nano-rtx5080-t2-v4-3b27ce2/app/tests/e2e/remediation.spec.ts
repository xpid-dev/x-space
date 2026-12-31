import { expect, type Page, test } from "@playwright/test";

const errorsByPage = new WeakMap<Page, string[]>();

test.beforeEach(async ({ page }) => {
	const errors: string[] = [];
	errorsByPage.set(page, errors);
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
});

test.afterEach(async ({ page }) => {
	expect(errorsByPage.get(page) ?? []).toEqual([]);
});

async function openGame(page: Page, motion: "reduce" | "no-preference" = "reduce"): Promise<void> {
	await page.emulateMedia({ reducedMotion: motion });
	await page.goto("/?test=1");
	await page.getByRole("button", { name: /LAUNCH MISSION/ }).click();
	await expect(page.getByRole("button", { name: "ROLL DICE" })).toBeVisible();
	await expect.poll(() => page.evaluate(() => Boolean(window.__spaceMonopolyTest))).toBe(true);
}

async function setScenario(
	page: Page,
	scenario: { position: number; credits?: number; inBlackHole?: boolean; blackHoleTurns?: number },
): Promise<void> {
	await page.evaluate((value) => window.__spaceMonopolyTest?.setScenario(value), scenario);
}

async function queueAndRoll(page: Page, ...dice: number[]): Promise<void> {
	await page.evaluate((values) => window.__spaceMonopolyTest?.queueDice(...values), dice);
	await page.getByRole("button", { name: "ROLL DICE" }).click();
}

async function expectToken(page: Page, playerId: number, position: number): Promise<void> {
	const token = page.locator(`[data-player-id="${playerId}"][data-settled="true"]`);
	await expect(token).toBeVisible();
	await expect(token).toHaveAttribute("data-position", String(position));
}

test("an unfunded third failed trapped roll auto-pays and escapes", async ({ page }) => {
	await openGame(page);
	await setScenario(page, { position: 14, credits: 0, inBlackHole: true, blackHoleTurns: 2 });
	await queueAndRoll(page, 1, 2);
	await expectToken(page, 0, 17);
	expect(
		await page.evaluate(() => window.__spaceMonopolyTest?.getState()?.players[0]?.credits),
	).toBe(-50);
});

test("a settled die exposes its rolled five face", async ({ page }) => {
	await openGame(page);
	await page.evaluate(() => window.__spaceMonopolyTest?.queueDice(5, 5));
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	const cube = page.locator('.cube[data-die="5"]').first();
	await expect(page.locator(".cube-scene").first()).toBeVisible();
	const faceFiveIsHit = await cube.evaluate((element) => {
		const scene = element.closest(".cube-scene")?.getBoundingClientRect();
		if (!scene) return false;
		return document
			.elementsFromPoint(scene.x + scene.width / 2, scene.y + scene.height / 2)
			.some((hit) => hit.classList.contains("cube-face") && hit.classList.contains("face-5"));
	});
	expect(faceFiveIsHit).toBe(true);
});

test("Black Hole capture starts at Space 14 and leaves an orbital hover", async ({ page }) => {
	await openGame(page, "no-preference");
	await setScenario(page, { position: 12 });
	await page.evaluate(() => {
		const root = document.documentElement;
		delete root.dataset.capturePosition;
		const observer = new MutationObserver(() => {
			if (root.dataset.capturePosition || !document.querySelector(".portal-fx.capture")) return;
			root.dataset.capturePosition =
				document.querySelector<HTMLElement>(".flight-token")?.dataset.position ?? "missing";
		});
		observer.observe(document.body, {
			childList: true,
			subtree: true,
			attributes: true,
			attributeFilter: ["class", "data-position"],
		});
	});
	await page.evaluate(() => window.__spaceMonopolyTest?.queueDice(1, 1));
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await expectToken(page, 0, 14);
	expect(await page.evaluate(() => document.documentElement.dataset.capturePosition)).toBe("14");
	await expect(
		page.locator('.token-shell[data-player-id="0"][data-captured="true"]'),
	).toBeVisible();
});

test.describe("mobile flight scrolling", () => {
	test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

	test("keeps the flight token attached to its dock", async ({ page }) => {
		await openGame(page, "no-preference");
		await setScenario(page, { position: 0 });
		await page.evaluate(() => window.__spaceMonopolyTest?.queueDice(6, 6));
		await page.getByRole("button", { name: "ROLL DICE" }).click();
		await page.waitForSelector(".flight-token");
		await page.waitForFunction(
			() => Number(document.querySelector<HTMLElement>(".flight-token")?.dataset.position) >= 2,
		);
		const sample = await page.evaluate(async () => {
			const ring = document.querySelector(".orbital-ring");
			if (!ring) throw new Error("Missing orbital ring");
			const before = ring.scrollTop;
			ring.scrollTop = before > 300 ? before - 300 : before + 300;
			await new Promise(requestAnimationFrame);
			const flight = document.querySelector<HTMLElement>(".flight-token");
			const position = flight?.dataset.position;
			const dock =
				position === undefined
					? null
					: document.querySelector<HTMLElement>(`[data-space-tile="${position}"] .token-dock`);
			if (!flight || !dock) throw new Error("Missing flight or dock");
			const tokenRect = flight.getBoundingClientRect();
			const dockRect = dock.getBoundingClientRect();
			return {
				before,
				after: ring.scrollTop,
				scrolling: flight.classList.contains("scrolling"),
				transition: getComputedStyle(flight).transition,
				deltaX: tokenRect.x + tokenRect.width / 2 - (dockRect.x + dockRect.width / 2),
				deltaY: tokenRect.y + tokenRect.height / 2 - (dockRect.y + dockRect.height / 2),
			};
		});
		expect(sample.after).not.toBe(sample.before);
		expect(sample.scrolling).toBe(true);
		expect(sample.transition).toBe("none");
		expect(Math.abs(sample.deltaX)).toBeLessThanOrEqual(1);
		expect(Math.abs(sample.deltaY)).toBeLessThanOrEqual(10);
	});
});
