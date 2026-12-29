import { expect, type Page, test } from "@playwright/test";

const SAVE_KEY = "space-monopoly.game";
const SETTINGS_KEY = "space-monopoly.settings";

function watchErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	return errors;
}

async function startGame(page: Page, search = "?rolls=1,1,2,2"): Promise<string[]> {
	const errors = watchErrors(page);
	await page.goto(`/${search}`);
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await page.getByTestId("start-match").click();
	await expect(page.getByTestId("board")).toBeVisible();
	return errors;
}

async function resume(page: Page): Promise<void> {
	await expect(page.getByTestId("resume-dialog")).toBeVisible();
	await page.getByTestId("resume-game").click();
	await expect(page.getByTestId("resume-dialog")).not.toBeVisible();
	await expect(page.getByTestId("board")).toBeVisible();
}

test("reload resumes the exact pending purchase and remaining dice", async ({ page }) => {
	const errors = await startGame(page);
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("purchase-dialog")).toBeVisible();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "purchase");
	await expect(page.getByTestId("dice")).toHaveAttribute("data-values", "1-1");

	await page.reload();
	await resume(page);
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "purchase");
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-position", "2");
	await expect(page.getByTestId("dice")).toHaveAttribute("data-values", "1-1");
	await expect(page.getByTestId("purchase-dialog")).toBeVisible();

	await page.getByTestId("pass-purchase").click();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "auction");
	await page.getByTestId("auction-drop").click();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "awaiting-end");
	await page.getByTestId("end-turn").click();
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("dice")).toHaveAttribute("data-values", "2-2");
	expect(errors).toEqual([]);
});

test("pending card reload preserves the card and consumes queued inputs exactly once", async ({
	page,
}) => {
	const errors = await startGame(page, "?scenario=repeat-card&rolls=1,1,2,2&cards=solar-wind");
	await page.getByTestId("roll-dice").click();
	const card = page.getByTestId("card-dialog");
	await expect(card).toBeVisible();
	await expect(card).toHaveAttribute("data-card-id", "solar-wind");
	const drawId = await card.getAttribute("data-draw-id");

	await page.reload();
	await resume(page);
	await expect(card).toBeVisible();
	await expect(card).toHaveAttribute("data-card-id", "solar-wind");
	await expect(card).toHaveAttribute("data-draw-id", drawId ?? "");
	await page.getByTestId("resolve-card").click();
	await page.getByTestId("end-turn").click();
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("dice")).toHaveAttribute("data-values", "2-2");
	expect(errors).toEqual([]);
});

test("Start New Game clears the saved match instead of resurrecting it", async ({ page }) => {
	const errors = await startGame(page);
	await page.getByTestId("roll-dice").click();
	await page.reload();
	await expect(page.getByTestId("resume-dialog")).toBeVisible();
	await page.getByTestId("start-new-game").click();
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await expect(page.getByTestId("resume-dialog")).not.toBeVisible();
	expect(await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY)).toBeNull();
	await page.getByTestId("start-match").click();
	await expect(page.getByTestId("board")).toBeVisible();
	expect(errors).toEqual([]);
});

test("Resume requires an explicit choice instead of Escape or outside dismissal", async ({
	page,
}) => {
	const errors = await startGame(page);
	await page.getByTestId("roll-dice").click();
	await page.reload();
	const dialog = page.getByTestId("resume-dialog");
	await expect(dialog).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(dialog).toBeVisible();
	await page.mouse.click(4, 4);
	await expect(dialog).toBeVisible();
	await page.getByTestId("start-new-game").click();
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await expect(dialog).not.toBeVisible();
	expect(errors).toEqual([]);
});

test("inconsistent saved card queues are rejected as corrupt", async ({ page }) => {
	const errors = await startGame(page, "?scenario=repeat-card&rolls=1,1&cards=solar-wind");
	await page.evaluate((key) => {
		const envelope = JSON.parse(localStorage.getItem(key) ?? "{}");
		envelope.session.cards = ["hull-repair"];
		localStorage.setItem(key, JSON.stringify(envelope));
	}, SAVE_KEY);
	await page.reload();
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await expect(page.getByTestId("setup-screen")).toContainText("could not be read");
	await expect(page.getByTestId("resume-dialog")).toHaveCount(0);
	await page.getByTestId("start-match").click();
	await expect(page.getByTestId("board")).toBeVisible();
	expect(errors).toEqual([]);
});

test("corrupt saves fall back to Setup with a recovery message", async ({ page }) => {
	const errors = watchErrors(page);
	await page.addInitScript(({ key, value }) => localStorage.setItem(key, value), {
		key: SAVE_KEY,
		value: "not-json",
	});
	await page.goto("/");
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await expect(page.getByTestId("setup-screen")).toContainText("could not be read");
	await expect(page.getByTestId("resume-dialog")).toHaveCount(0);
	await page.getByTestId("start-match").click();
	await expect(page.getByTestId("board")).toBeVisible();
	expect(errors).toEqual([]);
});

test("incompatible saves are discarded without crashing", async ({ page }) => {
	const errors = watchErrors(page);
	await page.addInitScript(({ key, value }) => localStorage.setItem(key, value), {
		key: SAVE_KEY,
		value: JSON.stringify({ schemaVersion: 999 }),
	});
	await page.goto("/");
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await expect(page.getByTestId("setup-screen")).toContainText("incompatible version");
	await expect(page.getByTestId("resume-dialog")).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("failed autosaves preserve the previous pending save and queues", async ({ page }) => {
	const errors = await startGame(page, "?rolls=1,1,2,2&cards=solar-wind");
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("purchase-dialog")).toBeVisible();
	const previousSave = await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY);
	await page.evaluate((key) => {
		const original = Storage.prototype.setItem;
		Storage.prototype.setItem = function (storageKey, value) {
			if (storageKey === key) throw new DOMException("Storage full", "QuotaExceededError");
			original.call(this, storageKey, value);
		};
	}, SAVE_KEY);
	await page.getByTestId("pass-purchase").click();
	expect(await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY)).toBe(previousSave);
	await page.reload();
	await resume(page);
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "purchase");
	await expect(page.getByTestId("dice")).toHaveAttribute("data-values", "1-1");
	expect(errors).toEqual([]);
});

test("failed save cleanup preserves the previous pending save and queues", async ({ page }) => {
	const errors = await startGame(page, "?rolls=1,1,2,2&cards=solar-wind");
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("purchase-dialog")).toBeVisible();
	const previousSave = await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY);
	await page.evaluate((key) => {
		const originalSet = Storage.prototype.setItem;
		const originalRemove = Storage.prototype.removeItem;
		Storage.prototype.setItem = function (storageKey, value) {
			if (storageKey === key) throw new DOMException("Storage full", "QuotaExceededError");
			originalSet.call(this, storageKey, value);
		};
		Storage.prototype.removeItem = function (storageKey) {
			if (storageKey === key) throw new DOMException("Storage blocked", "SecurityError");
			originalRemove.call(this, storageKey);
		};
	}, SAVE_KEY);
	await page.getByTestId("pass-purchase").click();
	expect(await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY)).toBe(previousSave);
	await page.reload();
	await resume(page);
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "purchase");
	await expect(page.getByTestId("dice")).toHaveAttribute("data-values", "1-1");
	expect(errors).toEqual([]);
});

test("mute preference survives reload and resume", async ({ page }) => {
	const errors = await startGame(page);
	const toggle = page.getByTestId("mute-toggle");
	await expect(toggle).toHaveAttribute("aria-pressed", "false");
	await toggle.click();
	await expect(toggle).toHaveAttribute("aria-pressed", "true");
	await expect(toggle).toHaveText("Unmute");
	expect(
		await page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "{}").muted, SETTINGS_KEY),
	).toBe(true);

	await page.reload();
	await resume(page);
	await expect(page.getByTestId("mute-toggle")).toHaveAttribute("aria-pressed", "true");
	await page.getByTestId("mute-toggle").click();
	await expect(page.getByTestId("mute-toggle")).toHaveAttribute("aria-pressed", "false");
	expect(errors).toEqual([]);
});
