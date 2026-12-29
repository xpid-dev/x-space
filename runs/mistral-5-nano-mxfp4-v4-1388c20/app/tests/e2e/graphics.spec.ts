import { expect, type Page, test } from "@playwright/test";

const SETTINGS_KEY = "space-monopoly.settings";
const SAVE_KEY = "space-monopoly.game";

function watchErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	return errors;
}

async function startGame(
	page: Page,
	rolls: number[],
	mode: "classic-hud" | "enhanced-visuals" | null = "enhanced-visuals",
	cardId?: string,
	scenario?: string,
	playerCount = 2,
): Promise<string[]> {
	const errors = watchErrors(page);
	if (mode) {
		await page.addInitScript(
			({ key, selected }) => {
				if (!localStorage.getItem(key)) {
					localStorage.setItem(
						key,
						JSON.stringify({ schemaVersion: 1, muted: false, graphicsMode: selected }),
					);
				}
			},
			{ key: SETTINGS_KEY, selected: mode },
		);
	}
	const params = new URLSearchParams({ rolls: rolls.join(",") });
	if (cardId) params.set("cards", cardId);
	if (scenario) params.set("scenario", scenario);
	await page.goto(`/?${params.toString()}`);
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	if (playerCount !== 2) await page.getByTestId(`player-count-${playerCount}`).click();
	await page.getByTestId("start-match").click();
	await expect(page.getByTestId("board")).toBeVisible();
	return errors;
}

async function expectSettled(page: Page, player: number, space: number): Promise<void> {
	const token = page.locator(`.ship-token[data-player="${player}"]`);
	await expect(token).toHaveAttribute("data-space", String(space));
	await expect(token).toHaveAttribute("data-moving", "false");
}

async function settleAuctions(page: Page): Promise<void> {
	for (let index = 0; index < 8; index += 1) {
		if ((await page.getByTestId("game-hud").getAttribute("data-phase")) !== "auction") return;
		const drop = page.getByTestId("auction-drop");
		await expect(drop).toBeVisible();
		await drop.click();
	}
	throw new Error("Auction did not settle");
}

async function resolveDialog(page: Page): Promise<void> {
	const passed = await page.getByTestId("pass-purchase").isVisible();
	if (passed) {
		await page.getByTestId("pass-purchase").click();
		await page.waitForFunction(() => {
			const phase = document.querySelector('[data-testid="game-hud"]')?.getAttribute("data-phase");
			return phase !== "purchase";
		});
		await settleAuctions(page);
	} else if (await page.getByTestId("resolve-card").isVisible()) {
		await page.getByTestId("resolve-card").click();
	} else if (await page.getByTestId("skip-upgrade").isVisible()) {
		await page.getByTestId("skip-upgrade").click();
	}
}

async function roll(
	page: Page,
	player: number,
	dice: [number, number],
	space: number,
): Promise<void> {
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-active-player", String(player));
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("dice")).toHaveAttribute("data-values", dice.join("-"));
	await expectSettled(page, player, space);
}

async function takeTurn(
	page: Page,
	player: number,
	dice: [number, number],
	space: number,
): Promise<void> {
	await roll(page, player, dice, space);
	await resolveDialog(page);
	await page.getByTestId("end-turn").click();
}

async function resume(page: Page): Promise<void> {
	await page.getByTestId("resume-game").click();
	await expect(page.getByTestId("board")).toBeVisible();
}

test("graphics mode toggles mid-game without losing state and survives reload", async ({
	page,
}) => {
	const errors = await startGame(page, [1, 1, 2, 2]);
	await roll(page, 0, [1, 1], 2);
	await resolveDialog(page);
	const hud = page.getByTestId("game-hud");
	const before = {
		phase: await hud.getAttribute("data-phase"),
		position: await hud.getAttribute("data-position"),
		credits: await hud.getAttribute("data-credits"),
		dice: await page.getByTestId("dice").getAttribute("data-values"),
	};
	const toggle = page.getByTestId("graphics-toggle");
	await toggle.click();
	await expect(toggle).toHaveAttribute("data-graphics-mode", "classic-hud");
	await expect(page.getByTestId("space-backdrop")).toHaveCount(0);
	await expect(hud).toHaveAttribute("data-phase", before.phase ?? "");
	await expect(hud).toHaveAttribute("data-position", before.position ?? "");
	await expect(hud).toHaveAttribute("data-credits", before.credits ?? "");
	await expect(page.getByTestId("dice")).toHaveAttribute("data-values", before.dice ?? "");
	await toggle.click();
	await expect(toggle).toHaveAttribute("data-graphics-mode", "enhanced-visuals");
	await expect(page.getByTestId("space-backdrop")).toBeVisible();
	await page.reload();
	await resume(page);
	await expect(toggle).toHaveAttribute("data-graphics-mode", "enhanced-visuals");
	await expect(hud).toHaveAttribute("data-phase", before.phase ?? "");
	await expect(hud).toHaveAttribute("data-position", before.position ?? "");
	expect(errors).toEqual([]);
});

test("mode changes settle an active enhanced glide", async ({ page }) => {
	const errors = await startGame(page, [1, 1], "enhanced-visuals", undefined, "starbase");
	const token = page.locator('.ship-token[data-player="0"]');
	await page.getByTestId("roll-dice").click();
	await expect(token).toHaveAttribute("data-moving", "true");
	await expect(token).toHaveAttribute("data-motion-path", "tile");
	await page.getByTestId("graphics-toggle-dialog").click();
	await expectSettled(page, 0, 2);
	await expect(page.getByTestId("graphics-toggle")).toHaveAttribute(
		"data-graphics-mode",
		"classic-hud",
	);
	await expect(page.getByTestId("action-dialog")).toHaveAttribute("data-phase", "upgrade");
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "upgrade");
	expect(await token.evaluate((element) => element.getAnimations().length)).toBe(0);
	await expect(page.getByTestId("space-backdrop")).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("reduced motion defaults to Classic and disables canvas and ship animation", async ({
	page,
}) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	const errors = await startGame(page, [1, 1], null);
	await expect(page.getByTestId("graphics-toggle")).toHaveAttribute(
		"data-graphics-mode",
		"classic-hud",
	);
	await expect(page.getByTestId("space-backdrop")).toHaveCount(0);
	const token = page.locator('.ship-token[data-player="0"]');
	await page.getByTestId("roll-dice").click();
	await expectSettled(page, 0, 2);
	expect(await token.evaluate((element) => element.getAnimations().length)).toBe(0);
	expect(await token.evaluate((element) => getComputedStyle(element).transitionProperty)).toBe(
		"none",
	);
	expect(errors).toEqual([]);
});

test("changing to reduced motion cancels active motion and removes the canvas", async ({
	page,
}) => {
	const errors = await startGame(page, [6, 6]);
	const token = page.locator('.ship-token[data-player="0"]');
	await page.getByTestId("roll-dice").click();
	await expect(token).toHaveAttribute("data-moving", "true");
	await page.emulateMedia({ reducedMotion: "reduce" });
	await expectSettled(page, 0, 12);
	await expect(page.getByTestId("space-backdrop")).toHaveCount(0);
	expect(await token.evaluate((element) => element.getAnimations().length)).toBe(0);
	expect(errors).toEqual([]);
});

test("canvas pauses on visibility change and tears down on mode switch", async ({ page }) => {
	await page.addInitScript(() => {
		const request = window.requestAnimationFrame.bind(window);
		const cancel = window.cancelAnimationFrame.bind(window);
		const active = new Set<number>();
		Object.assign(window, { __activeRaf: active });
		window.requestAnimationFrame = (callback) => {
			let id = 0;
			id = request((time) => {
				active.delete(id);
				callback(time);
			});
			active.add(id);
			return id;
		};
		window.cancelAnimationFrame = (id) => {
			active.delete(id);
			cancel(id);
		};
	});
	const errors = await startGame(page, [1, 1]);
	const canvas = page.getByTestId("space-backdrop");
	await expect(canvas).toHaveAttribute("data-raf", "running");
	const activeRaf = () =>
		page.evaluate(() => (window as unknown as { __activeRaf: Set<number> }).__activeRaf.size);
	await page.evaluate(() => {
		Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
		document.dispatchEvent(new Event("visibilitychange"));
	});
	await expect(canvas).toHaveAttribute("data-raf", "idle");
	await expect.poll(activeRaf).toBe(0);
	await page.evaluate(() => {
		Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
		document.dispatchEvent(new Event("visibilitychange"));
	});
	await expect(canvas).toHaveAttribute("data-raf", "running");
	await page.getByTestId("graphics-toggle").click();
	await expect(canvas).toHaveCount(0);
	await expect.poll(activeRaf).toBe(0);
	await page.getByTestId("graphics-toggle").click();
	await expect(canvas).toBeVisible();
	await page.reload();
	await page.getByTestId("start-new-game").click();
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await expect(canvas).toHaveCount(0);
	await expect.poll(activeRaf).toBe(0);
	expect(errors).toEqual([]);
});

test("a failed roll save does not publish motion or change the token", async ({ page }) => {
	const errors = await startGame(page, [1, 1]);
	const previousSave = await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY);
	await page.evaluate((key) => {
		const original = Storage.prototype.setItem;
		Storage.prototype.setItem = function (storageKey, value) {
			if (storageKey === key) throw new DOMException("Storage full", "QuotaExceededError");
			original.call(this, storageKey, value);
		};
	}, SAVE_KEY);
	const token = page.locator('.ship-token[data-player="0"]');
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "awaiting-roll");
	await expect(token).toHaveAttribute("data-space", "0");
	await expect(token).toHaveAttribute("data-moving", "false");
	expect(await token.evaluate((element) => element.getAnimations().length)).toBe(0);
	await expect(page.locator("[data-testid^='space-effect-']")).toHaveCount(0);
	expect(await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY)).toBe(previousSave);
	expect(errors).toEqual([]);
});

test("Beta warp shows hyperspace and the canonical Earth badge", async ({ page }) => {
	const errors = await startGame(
		page,
		[6, 6, 1, 1, 3, 4, 1, 1, 1, 1],
		"enhanced-visuals",
		"solar-flare",
	);
	await takeTurn(page, 0, [6, 6], 12);
	await takeTurn(page, 1, [1, 1], 2);
	await takeTurn(page, 0, [3, 4], 19);
	await takeTurn(page, 1, [1, 1], 4);
	await page.getByTestId("roll-dice").click();
	const wormhole = page.getByTestId("space-effect-wormhole");
	await expect(wormhole).toBeVisible();
	await expect(page.getByTestId("space-effect-earth")).toBeVisible();
	await expect(page.getByTestId("space-effect-earth")).toHaveText("+200 CR");
	const centerOffset = await wormhole.evaluate((element) => {
		const from = element.dataset.from;
		const tile = from
			? document.querySelector<HTMLElement>(`.tile-position[data-space="${from}"]`)
			: null;
		if (!tile) throw new Error("Wormhole source tile is missing");
		const effectBox = element.getBoundingClientRect();
		const tileBox = tile.getBoundingClientRect();
		return {
			x: effectBox.x + effectBox.width / 2 - (tileBox.x + tileBox.width / 2),
			y: effectBox.y + effectBox.height / 2 - (tileBox.y + tileBox.height / 2),
		};
	});
	expect(Math.abs(centerOffset.x)).toBeLessThan(1);
	expect(Math.abs(centerOffset.y)).toBeLessThan(1);
	await wormhole.locator(".warp-streak").evaluate((element) => {
		element.dispatchEvent(new AnimationEvent("animationend", { bubbles: true }));
	});
	await expect(wormhole).toBeVisible();
	await expectSettled(page, 0, 7);
	expect(errors).toEqual([]);
});

test("landing in the Black Hole shows one vortex effect", async ({ page }) => {
	const errors = await startGame(page, [6, 6, 1, 1, 1, 1], "enhanced-visuals", "solar-flare");
	await takeTurn(page, 0, [6, 6], 12);
	await takeTurn(page, 1, [1, 1], 2);
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("space-effect-black-hole")).toBeVisible();
	await expectSettled(page, 0, 14);
	await expect(page.getByTestId("space-effect-black-hole")).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("enhanced clearance keeps bottom-row markers inside their dock and tile", async ({ page }) => {
	const errors = await startGame(
		page,
		[1, 1, 1, 1, 1, 1, 1, 1],
		"enhanced-visuals",
		undefined,
		undefined,
		4,
	);
	await takeTurn(page, 0, [1, 1], 2);
	await takeTurn(page, 1, [1, 1], 2);

	for (const player of [2, 3]) {
		const token = page.locator(`.ship-token[data-player="${player}"]`);
		await page.getByTestId("roll-dice").click();
		await expect(token).toHaveAttribute("data-moving", "true");
		const geometry = await token.evaluate((element) => {
			const marker = element.querySelector<HTMLElement>(".ship-marker");
			const dock = element.querySelector<HTMLElement>(".ship-dock");
			const surface = document.querySelector<HTMLElement>(
				`.board-tile[data-space="${element.dataset.space}"] .tile-surface`,
			);
			if (!marker || !dock || !surface) throw new Error("Marker geometry is missing");
			const animations = [...element.getAnimations(), ...marker.getAnimations()];
			for (const animation of animations) {
				animation.pause();
				animation.currentTime = 30;
			}
			const markerBox = marker.getBoundingClientRect();
			const dockBox = dock.getBoundingClientRect();
			const surfaceBox = surface.getBoundingClientRect();
			return {
				animationCount: animations.length,
				outsideDock:
					markerBox.left < dockBox.left - 1 ||
					markerBox.right > dockBox.right + 1 ||
					markerBox.top < dockBox.top - 1 ||
					markerBox.bottom > dockBox.bottom + 1,
				outsideSurface:
					markerBox.left < surfaceBox.left - 1 ||
					markerBox.right > surfaceBox.right + 1 ||
					markerBox.top < surfaceBox.top - 1 ||
					markerBox.bottom > surfaceBox.bottom + 1,
			};
		});
		expect(geometry.animationCount).toBeGreaterThan(0);
		expect(geometry.outsideDock).toBe(false);
		expect(geometry.outsideSurface).toBe(false);
		await token.evaluate((element) => {
			const marker = element.querySelector<HTMLElement>(".ship-marker");
			for (const animation of [...element.getAnimations(), ...(marker?.getAnimations() ?? [])]) {
				animation.play();
			}
		});
		await expectSettled(page, player, 2);
		await resolveDialog(page);
		await page.getByTestId("end-turn").click();
	}
	expect(errors).toEqual([]);
});

test("enhanced movement keeps tile origins and delays Black Hole until landing", async ({
	page,
}) => {
	const errors = await startGame(page, [1, 1, 1, 1, 6, 6], "enhanced-visuals", "solar-flare");
	await takeTurn(page, 0, [1, 1], 2);
	await takeTurn(page, 1, [1, 1], 2);
	const token = page.locator('.ship-token[data-player="0"]');
	await page.getByTestId("roll-dice").click();
	await expect(token).toHaveAttribute("data-moving", "true");
	const offset = await token.evaluate((element) => {
		const animation = element.getAnimations()[0];
		const tile = document.querySelector<HTMLElement>('.tile-position[data-space="2"]');
		if (!animation || !tile) throw new Error("Active movement geometry is missing");
		animation.pause();
		animation.currentTime = 0;
		const tokenBox = element.getBoundingClientRect();
		const tileBox = tile.getBoundingClientRect();
		return { x: tokenBox.x - tileBox.x, y: tokenBox.y - tileBox.y };
	});
	expect(Math.abs(offset.x)).toBeLessThan(1);
	expect(Math.abs(offset.y)).toBeLessThan(1);
	await expect(page.getByTestId("space-effect-black-hole")).toHaveCount(0);
	expect(errors).toEqual([]);
});
