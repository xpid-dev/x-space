import { expect, type Page, test } from "@playwright/test";
import { createGame } from "../../src/lib/engine/game";
import type { DiceRoll, GameState, SpaceIndex } from "../../src/lib/engine/types";

const SAVE_KEY = "space-monopoly.save";
const GRAPHICS_KEY = "space-monopoly.graphics";

function watchErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	return errors;
}

function at(state: GameState, position: SpaceIndex): GameState {
	return {
		...state,
		players: state.players.map((player) => (player.id === 0 ? { ...player, position } : player)),
	};
}

async function loadFixture(
	page: Page,
	state: GameState,
	rolls: readonly DiceRoll[] = [],
): Promise<void> {
	await page.goto("/?e2e=1");
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/ })).toBeVisible();
	await page.evaluate(
		(fixture) => {
			const api = window.__spaceMonopolyE2E;
			if (!api) throw new Error("E2E game seam is not installed");
			api.loadGame(fixture.state, fixture.rolls);
		},
		{ state, rolls },
	);
	await expect(page.locator("[data-game-screen]")).toBeVisible();
	await expect(page.locator("[data-board='tactical']")).toHaveAttribute(
		"data-choreography",
		"settled",
	);
}

async function selectEnhanced(page: Page): Promise<void> {
	const control = page.getByRole("switch", { name: "Graphics Mode" });
	await expect(control).toBeVisible();
	if ((await control.getAttribute("aria-checked")) !== "true") await control.click();
	await expect(control).toHaveAttribute("aria-checked", "true");
	await expect(page.locator("[data-board='tactical']")).toHaveAttribute(
		"data-graphics-mode",
		"enhanced",
	);
	await expect(page.locator("[data-space-backdrop]")).toBeVisible();
}

async function selectClassic(page: Page): Promise<void> {
	const control = page.getByRole("switch", { name: "Graphics Mode" });
	if ((await control.getAttribute("aria-checked")) === "true") await control.click();
	await expect(control).toHaveAttribute("aria-checked", "false");
	await expect(page.locator("[data-board='tactical']")).toHaveAttribute(
		"data-graphics-mode",
		"classic",
	);
	await expect(page.locator("[data-space-backdrop]")).toHaveCount(0);
}

function token(page: Page, space: SpaceIndex) {
	return page.locator(
		`[data-board='tactical'] [data-context='board'][data-player='0'][data-space='${space}']`,
	);
}

async function expectSettledAt(page: Page, space: SpaceIndex): Promise<void> {
	await expect(page.locator("[data-board='tactical']")).toHaveAttribute(
		"data-choreography",
		"settled",
	);
	await expect(token(page, space)).toBeVisible();
}

async function saveValue(page: Page): Promise<string | null> {
	return page.evaluate((key) => window.localStorage.getItem(key), SAVE_KEY);
}

async function installRafAudit(page: Page): Promise<void> {
	await page.addInitScript(() => {
		const request = window.requestAnimationFrame.bind(window);
		const cancel = window.cancelAnimationFrame.bind(window);
		const pending = new Set<number>();
		const update = () => {
			const root = document.querySelector<HTMLElement>("html");
			if (root) root.dataset.rafPending = String(pending.size);
		};
		window.requestAnimationFrame = (callback) => {
			let id = 0;
			id = request((time) => {
				pending.delete(id);
				update();
				callback(time);
			});
			pending.add(id);
			update();
			return id;
		};
		window.cancelAnimationFrame = (id) => {
			pending.delete(id);
			update();
			cancel(id);
		};
		update();
	});
}

async function pendingFrames(page: Page): Promise<number> {
	return page.evaluate(() =>
		Number(document.querySelector<HTMLElement>("html")?.dataset.rafPending ?? 0),
	);
}

test("mid-flight Graphics Mode toggles preserve the exact save and turn state", async ({
	page,
}) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await loadFixture(
		page,
		at(
			createGame(2, undefined, () => 0),
			19,
		),
		[[1, 1]],
	);
	await selectEnhanced(page);
	await page.getByRole("button", { name: "ROLL DICE", exact: true }).click();
	await expect(page.locator("[data-board='tactical']")).toHaveAttribute(
		"data-choreography",
		"flying",
	);
	const before = await saveValue(page);
	await selectClassic(page);
	await expectSettledAt(page, 7);
	await expect
		.poll(() =>
			page
				.locator('.fleet-slot[data-player="0"]')
				.evaluate((element) => getComputedStyle(element).transitionDuration),
		)
		.toBe("0s");
	await selectEnhanced(page);
	await expectSettledAt(page, 7);
	expect(await saveValue(page)).toBe(before);
	await expect(page.locator(".credit-readout strong")).toHaveText("1,700");
	await expect(page.locator(".dispatch-list")).toContainText("ARRIVED · SECTOR 07");
	expect(errors).toEqual([]);
});

test("Graphics Mode preference survives reload without rewriting the save", async ({ page }) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await loadFixture(
		page,
		createGame(2, undefined, () => 0),
	);
	const control = page.getByRole("switch", { name: "Graphics Mode" });
	if ((await control.getAttribute("aria-checked")) === "true") await control.click();
	await selectEnhanced(page);
	const save = await saveValue(page);
	expect(await page.evaluate((key) => localStorage.getItem(key), GRAPHICS_KEY)).toBe('"enhanced"');
	await page.reload();
	await page.getByRole("button", { name: "RESUME GAME", exact: true }).click();
	await expect(page.locator("[data-board='tactical']")).toHaveAttribute(
		"data-graphics-mode",
		"enhanced",
	);
	await selectClassic(page);
	expect(await saveValue(page)).toBe(save);
	await page.reload();
	await page.getByRole("button", { name: "RESUME GAME", exact: true }).click();
	await expect(page.locator("[data-board='tactical']")).toHaveAttribute(
		"data-graphics-mode",
		"classic",
	);
	await expect(page.locator("[data-space-backdrop]")).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("reduced motion forces Classic without saving the override", async ({ page }) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.addInitScript((key) => localStorage.setItem(key, '"enhanced"'), GRAPHICS_KEY);
	await loadFixture(
		page,
		at(
			createGame(2, undefined, () => 0),
			19,
		),
		[[1, 1]],
	);
	const control = page.getByRole("switch", { name: "Graphics Mode" });
	await expect(control).toHaveAttribute("aria-checked", "false");
	await expect(control).toBeDisabled();
	await expect(page.locator("[data-space-backdrop]")).toHaveCount(0);
	await page.getByRole("button", { name: "ROLL DICE", exact: true }).click();
	await expectSettledAt(page, 7);
	await expect(page.locator(".credit-readout strong")).toHaveText("1,700");
	expect(await page.evaluate((key) => localStorage.getItem(key), GRAPHICS_KEY)).toBe('"enhanced"');
	expect(errors).toEqual([]);
});

test("a live reduced-motion change settles an Enhanced flight once", async ({ page }) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await loadFixture(
		page,
		at(
			createGame(2, undefined, () => 0),
			19,
		),
		[[1, 1]],
	);
	await selectEnhanced(page);
	await page.getByRole("button", { name: "ROLL DICE", exact: true }).click();
	await expect(page.locator("[data-board='tactical']")).toHaveAttribute(
		"data-choreography",
		"flying",
	);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await expectSettledAt(page, 7);
	await expect(page.locator("[data-space-backdrop]")).toHaveCount(0);
	await expect(page.locator("[data-effect-kind]")).toHaveCount(0);
	await expect(page.locator(".dispatch-list")).toContainText("EARTH FLYBY");
	expect((await page.locator(".dispatch-list").textContent())?.match(/EARTH FLYBY/g)).toHaveLength(
		1,
	);
	expect(errors).toEqual([]);
});

test("Canvas and rAF teardown are clean on toggle and New Mission", async ({ page }) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await installRafAudit(page);
	await loadFixture(
		page,
		createGame(2, undefined, () => 0),
	);
	await selectEnhanced(page);
	await expect.poll(() => pendingFrames(page)).toBeGreaterThan(0);
	await page.evaluate(() => {
		Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
		document.dispatchEvent(new Event("visibilitychange"));
	});
	await expect.poll(() => pendingFrames(page)).toBe(0);
	await page.evaluate(() => {
		Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
		document.dispatchEvent(new Event("visibilitychange"));
	});
	await expect.poll(() => pendingFrames(page)).toBeGreaterThan(0);
	await selectClassic(page);
	await expect.poll(() => pendingFrames(page)).toBe(0);
	await selectEnhanced(page);
	await expect.poll(() => pendingFrames(page)).toBeGreaterThan(0);
	await page.getByRole("button", { name: "FLIGHT MANUAL" }).first().click();
	await expect(page.locator("[data-space-backdrop]")).toHaveCount(0);
	await expect.poll(() => pendingFrames(page)).toBe(0);
	await page.getByRole("button", { name: "RETURN TO MISSION" }).click();
	await expect(page.locator("[data-space-backdrop]")).toBeVisible();
	await expect.poll(() => pendingFrames(page)).toBeGreaterThan(0);
	await page.getByRole("button", { name: "NEW MISSION", exact: true }).click();
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/ })).toBeVisible();
	await expect(page.locator("[data-space-backdrop]")).toHaveCount(0);
	await expect.poll(() => pendingFrames(page)).toBe(0);
	expect(errors).toEqual([]);
});

test("toggle during effect-only settlement releases a pending resolution", async ({ page }) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await loadFixture(
		page,
		at(
			createGame(2, undefined, () => 0),
			26,
		),
		[[2, 2]],
	);
	await selectEnhanced(page);
	await page.evaluate(() => {
		const board = document.querySelector<HTMLElement>("[data-board='tactical']");
		const control = document.querySelector<HTMLButtonElement>(
			'[role="switch"][aria-label="Graphics Mode"]',
		);
		if (!board || !control)
			throw new Error("Resolution toggle observer could not find its controls");
		const observer = new MutationObserver(() => {
			if (board.dataset.choreography !== "settled") return;
			observer.disconnect();
			if (control.getAttribute("aria-checked") === "true") control.click();
		});
		observer.observe(board, { attributes: true, attributeFilter: ["data-choreography"] });
	});
	await page.getByRole("button", { name: "ROLL DICE", exact: true }).click();
	await expect(page.locator("[data-action-dialog][data-resolution='purchase']")).toBeVisible();
	await expect(page.locator("[data-board='tactical']")).toHaveAttribute(
		"data-graphics-mode",
		"classic",
	);
	await expect(page.locator("[data-space-backdrop]")).toHaveCount(0);
	await expect(page.locator(".credit-readout strong")).toHaveText("1,700");
	expect(errors).toEqual([]);
});

test("Enhanced wormhole and Earth set-pieces expose warp, shockwave, and +200 CR telemetry", async ({
	page,
}) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await loadFixture(
		page,
		at(
			createGame(2, undefined, () => 0),
			19,
		),
		[[1, 1]],
	);
	await selectEnhanced(page);
	await page.getByRole("button", { name: "ROLL DICE", exact: true }).click();
	await expect(page.locator("[data-effect-kind='warp']")).toBeVisible();
	await expect(page.locator("[data-effect-kind='warp-exit']")).toBeVisible();
	await expect(page.locator("[data-effect-kind='earth'] .earth-badge")).toHaveText("+200 CR");
	await expectSettledAt(page, 7);
	await expect(page.locator("[data-effect-kind]")).toHaveCount(0);
	await expect(page.locator(".credit-readout strong")).toHaveText("1,700");
	expect(errors).toEqual([]);
});

test("Enhanced Black Hole capture spirals the owning ship into Space 14", async ({ page }) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await loadFixture(
		page,
		at(
			createGame(2, undefined, () => 0),
			12,
		),
		[[1, 1]],
	);
	await selectEnhanced(page);
	await page.getByRole("button", { name: "ROLL DICE", exact: true }).click();
	await expect(page.locator("[data-effect-kind='capture']")).toBeVisible();
	const capturingToken = page.locator("[data-context='board'][data-player='0'][data-space='14']");
	await expect(capturingToken).toHaveAttribute("data-capturing", "true");
	await expect(capturingToken).not.toHaveClass(/moving/);
	await expect(capturingToken.locator("svg")).toHaveCSS("animation-duration", "0.7s");
	await expect(page.locator("[data-context='effect']")).toHaveCount(0);
	await expectSettledAt(page, 14);
	await expect(token(page, 14)).toHaveAttribute("data-trapped", "true");
	await expect(page.locator(".fleet-chip.current")).toContainText("TRAPPED");
	await expect(page.locator("[data-effect-kind='capture']")).toBeVisible();
	await expect(page.locator("[data-effect-kind]")).toHaveCount(0);
	await expect(capturingToken).toHaveAttribute("data-capturing", "false");
	expect(errors).toEqual([]);
});

test("ordinary Earth flyby shows the canonical credit badge once", async ({ page }) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await loadFixture(
		page,
		at(
			createGame(2, undefined, () => 0),
			26,
		),
		[[1, 1]],
	);
	await selectEnhanced(page);
	await page.getByRole("button", { name: "ROLL DICE", exact: true }).click();
	await expectSettledAt(page, 0);
	await expect(page.locator("[data-effect-kind='earth'] .earth-badge")).toHaveText("+200 CR");
	await expect(page.getByRole("button", { name: "END TURN", exact: true })).toBeEnabled();
	await expect(page.locator(".credit-readout strong")).toHaveText("1,700");
	await expect(page.locator("[data-effect-kind]")).toHaveCount(0);
	expect(errors).toEqual([]);
});
