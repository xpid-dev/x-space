import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

function trackErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	return errors;
}

async function launch(page: Page, dice: string, count: 2 | 3 | 4 = 2, reduced = true) {
	const errors = trackErrors(page);
	if (reduced) await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto(`/?dice=${encodeURIComponent(dice)}`);
	await expect(page.locator("h1")).toHaveText("SPACE MONOPOLY");
	if (count !== 2) await page.locator(`[data-player-count="${count}"]`).click();
	await page.getByRole("button", { name: /launch mission/i }).click();
	await expect(page.locator('[data-testid="command-deck"]')).toBeVisible();
	await expect(page.locator("[data-space]")).toHaveCount(28);
	return errors;
}

async function roll(
	page: Page,
	playerId: string,
	position: number,
	phase: "awaitingEndTurn" | "awaitingEscape" = "awaitingEndTurn",
) {
	await page.getByRole("button", { name: /roll dice/i }).click();
	const deck = page.locator('[data-testid="command-deck"]');
	await expect(deck).toHaveAttribute("data-phase", phase);
	const token = page.locator(`[data-player-id="${playerId}"]`);
	await expect(token).toHaveAttribute("data-settled", "true");
	await expect(token).toHaveAttribute("data-position", String(position));
}

async function seekWarpExit(page: Page) {
	await page.waitForFunction(() => {
		const flight = document.querySelector('[data-flight-token="player-1"]');
		const ring = document.querySelector(".warp-exit .warp-ring");
		return Boolean(flight?.getAnimations().length && ring?.getAnimations().length);
	});
	return page.evaluate(() => {
		const flight = document.querySelector<HTMLElement>('[data-flight-token="player-1"]');
		const ring = document.querySelector<HTMLElement>(".warp-exit .warp-ring");
		const label = ring?.parentElement?.querySelector<HTMLElement>(".fx-label");
		const flightAnimation = flight?.getAnimations()[0];
		const exitAnimation = ring?.getAnimations()[0];
		const labelAnimation = label?.getAnimations()[0];
		if (!flight || !ring || !label || !flightAnimation || !exitAnimation || !labelAnimation)
			return null;
		const flightDuration = Number(flightAnimation.effect?.getTiming().duration);
		const exitDuration = Number(exitAnimation.effect?.getTiming().duration);
		const exitDelay = Number(exitAnimation.effect?.getTiming().delay);
		if (![flightDuration, exitDuration, exitDelay].every(Number.isFinite)) return null;
		flightAnimation.pause();
		exitAnimation.pause();
		labelAnimation.pause();
		exitAnimation.currentTime = 0;
		labelAnimation.currentTime = 0;
		const initialOpacity = Number(getComputedStyle(label).opacity);
		// Sample the exit ring at its 30% opacity peak, with the ship on the same clock.
		flightAnimation.currentTime = flightDuration - exitDuration * 0.7;
		exitAnimation.currentTime = exitDelay + exitDuration * 0.3;
		labelAnimation.currentTime = exitDelay + exitDuration * 0.3;
		const rect = flight.getBoundingClientRect();
		const sample = {
			x: rect.x,
			y: rect.y,
			opacity: Number(getComputedStyle(ring).opacity),
			initialOpacity,
		};
		flightAnimation.play();
		exitAnimation.play();
		labelAnimation.play();
		return sample;
	});
}

async function endTurn(page: Page, nextPlayerId: string) {
	await page.getByRole("button", { name: /end turn/i }).click();
	const deck = page.locator('[data-testid="command-deck"]');
	await expect(deck).toHaveAttribute("data-phase", "awaitingRoll");
	await expect(deck).toHaveAttribute("data-current-player", nextPlayerId);
}

async function takeTurn(page: Page, playerId: string, position: number, nextPlayerId: string) {
	await roll(page, playerId, position);
	await endTurn(page, nextPlayerId);
}

test("ordinary movement, rotation, wrap-around, and Earth grant settle correctly", async ({
	page,
}) => {
	const errors = await launch(page, "6,6;1,1;6,6;1,1;1,1;1,1;2,2");
	await takeTurn(page, "player-1", 12, "player-2");
	await takeTurn(page, "player-2", 2, "player-1");
	await takeTurn(page, "player-1", 24, "player-2");
	await takeTurn(page, "player-2", 4, "player-1");
	await takeTurn(page, "player-1", 26, "player-2");
	await takeTurn(page, "player-2", 6, "player-1");
	await roll(page, "player-1", 2);
	await expect(page.locator('[data-testid="command-deck"]')).toContainText("1,700 CR");
	await expect(page.locator(".dispatch-log")).toContainText("Earth Flyby: +200 CR");
	expect(errors).toEqual([]);
});

test("normal-motion roll exposes a settled token only after staged flight", async ({ page }) => {
	const errors = await launch(page, "1,2", 2, false);
	const token = page.locator('[data-player-id="player-1"]');
	const original = await token.elementHandle();
	if (!original) throw new Error("Missing original ship token");
	await page.getByRole("button", { name: /roll dice/i }).click();
	await expect(token).toHaveAttribute("data-settled", "false");
	await expect(token).toHaveAttribute("data-position", "3");
	await expect(page.locator('[data-flight-token="player-1"]')).toHaveAttribute(
		"data-motion",
		"flight",
	);
	await expect(token).toHaveAttribute("data-settled", "true");
	expect(await original.evaluate((element) => element.isConnected)).toBe(true);
	await expect(page.locator('[data-testid="command-deck"]')).toHaveAttribute(
		"data-phase",
		"awaitingEndTurn",
	);
	expect(errors).toEqual([]);
});

test("normal-motion wormhole keeps one ship on a staged cross-board vector", async ({ page }) => {
	const errors = await launch(page, "3,4", 2, false);
	const token = page.locator('[data-player-id="player-1"]');
	const original = await token.elementHandle();
	if (!original) throw new Error("Missing original ship token");
	await page.getByRole("button", { name: /roll dice/i }).click();
	await expect(token).toHaveAttribute("data-position", "7");
	await expect(token).toHaveAttribute("data-settled", "false");
	await expect(page.locator('[data-flight-token="player-1"]')).toHaveAttribute(
		"data-motion",
		"warp",
	);
	const vector = page.locator(".warp-vector-line");
	await expect(vector).toBeVisible();
	const vectorStart = await vector.getAttribute("x1");
	const vectorEnd = await vector.getAttribute("x2");
	expect(vectorStart).not.toBe(vectorEnd);
	const motion = await page.locator('[data-flight-token="player-1"]').evaluate((flight) => {
		const animation = flight.getAnimations()[0];
		const effect = animation?.effect;
		const keyframes = effect instanceof KeyframeEffect ? effect.getKeyframes() : [];
		if (keyframes.length === 0) throw new Error("Missing warp animation");
		const scales = keyframes.map((frame) => {
			const match =
				typeof frame.transform === "string" ? frame.transform.match(/scale\(([\d.]+)\)/) : null;
			return match ? Number(match[1]) : 1;
		});
		const vector = document.querySelector<SVGElement>(".warp-vector");
		return {
			minScale: Math.min(...scales),
			flightZ: Number(getComputedStyle(flight).zIndex),
			vectorZ: vector ? Number(getComputedStyle(vector).zIndex) : 0,
		};
	});
	expect(motion.minScale).toBeGreaterThanOrEqual(0.75);
	expect(motion.flightZ).toBeGreaterThan(motion.vectorZ);
	const exitSample = await seekWarpExit(page);
	if (!exitSample) throw new Error("Missing warp exit sample");
	expect(exitSample.initialOpacity).toBe(0);
	expect(exitSample.opacity).toBeGreaterThan(0.95);
	await expect(token).toHaveAttribute("data-position", "21");
	await expect(token).toHaveAttribute("data-settled", "true");
	const finalRect = await page.locator('[data-flight-token="player-1"]').evaluate((flight) => {
		const rect = flight.getBoundingClientRect();
		return { x: rect.x, y: rect.y };
	});
	expect(Math.abs(exitSample.x - finalRect.x)).toBeLessThan(2);
	expect(Math.abs(exitSample.y - finalRect.y)).toBeLessThan(2);
	expect(await original.evaluate((element) => element.isConnected)).toBe(true);
	expect(errors).toEqual([]);
});

test("normal-motion Black Hole capture spirals then retains a trapped hover", async ({ page }) => {
	const errors = await launch(page, "1,1;1,1;6,6;1,2");
	await takeTurn(page, "player-1", 2, "player-2");
	await takeTurn(page, "player-2", 2, "player-1");
	await page.emulateMedia({ reducedMotion: "no-preference" });
	const token = page.locator('[data-player-id="player-1"]');
	await page.getByRole("button", { name: /roll dice/i }).click();
	await expect(token).toHaveAttribute("data-position", "14");
	await expect(token).toHaveAttribute("data-capturing", "true");
	await expect(page.locator(".capture-fx")).toBeVisible();
	await expect(token).toHaveAttribute("data-settled", "true");
	await expect(token).toHaveClass(/is-trapped/);
	await expect
		.poll(() => token.evaluate((element) => getComputedStyle(element).animationName))
		.toMatch(/trapped-hover$/);
	await endTurn(page, "player-2");
	await page.getByRole("button", { name: /roll dice/i }).click();
	await expect(page.locator('[data-player-id="player-2"]')).toHaveAttribute(
		"data-settled",
		"false",
	);
	await expect(token).toHaveAttribute("data-settled", "true");
	await expect(token).toHaveAttribute("data-trapped", "true");
	await expect
		.poll(() => token.evaluate((element) => getComputedStyle(element).animationName))
		.toMatch(/trapped-hover$/);
	expect(errors).toEqual([]);
});

test("late Earth flyby remains visible after the arrival beat", async ({ page }) => {
	const errors = await launch(page, "6,6;1,1;2,2;1,1;6,6");
	await takeTurn(page, "player-1", 12, "player-2");
	await takeTurn(page, "player-2", 2, "player-1");
	await takeTurn(page, "player-1", 16, "player-2");
	await takeTurn(page, "player-2", 4, "player-1");
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await page.getByRole("button", { name: /roll dice/i }).click();
	const token = page.locator('[data-player-id="player-1"]');
	await expect(token).toHaveAttribute("data-position", "0");
	await expect(token).toHaveAttribute("data-settled", "true");
	const flyby = page.locator(".flyby-badge");
	await expect(flyby).toBeVisible();
	await expect(flyby).toHaveText("+200 CR");
	await expect(flyby).toBeHidden();
	expect(errors).toEqual([]);
});

test("Wormhole Alpha warps 7 to 21 without a recursive warp", async ({ page }) => {
	const errors = await launch(page, "3,4");
	await roll(page, "player-1", 21);
	await expect(page.locator('[data-player-id="player-1"]')).toHaveAttribute(
		"data-trapped",
		"false",
	);
	await expect(page.locator(".dispatch-log")).toContainText("warped via Alpha → Sector 21");
	expect(errors).toEqual([]);
});

test("Wormhole Beta warps 21 to 7 and awards one Earth grant", async ({ page }) => {
	const errors = await launch(page, "6,6;1,1;1,2;1,1;3,3");
	await takeTurn(page, "player-1", 12, "player-2");
	await takeTurn(page, "player-2", 2, "player-1");
	await takeTurn(page, "player-1", 15, "player-2");
	await takeTurn(page, "player-2", 4, "player-1");
	await roll(page, "player-1", 7);
	await expect(page.locator('[data-testid="command-deck"]')).toContainText("1,700 CR");
	await expect(page.locator(".dispatch-log")).toContainText("warped via Beta → Sector 7");
	expect(errors).toEqual([]);
});

test("Black Hole capture and paid escape use the pending roll", async ({ page }) => {
	const errors = await launch(page, "6,6;1,1;1,1;1,1;2,3");
	await takeTurn(page, "player-1", 12, "player-2");
	await takeTurn(page, "player-2", 2, "player-1");
	await roll(page, "player-1", 14);
	await expect(page.locator('[data-player-id="player-1"]')).toHaveAttribute("data-trapped", "true");
	await endTurn(page, "player-2");
	await takeTurn(page, "player-2", 4, "player-1");
	await roll(page, "player-1", 14, "awaitingEscape");
	await expect(page.getByRole("button", { name: /pay 50 cr/i })).toBeVisible();
	await page.getByRole("button", { name: /pay 50 cr/i }).click();
	const token = page.locator('[data-player-id="player-1"]');
	await expect(token).toHaveAttribute("data-position", "19");
	await expect(token).toHaveAttribute("data-settled", "true");
	await expect(token).toHaveAttribute("data-trapped", "false");
	await expect(page.locator('[data-testid="command-deck"]')).toContainText("1,450 CR");
	expect(errors).toEqual([]);
});

test("Black Hole doubles release without fuel payment", async ({ page }) => {
	const errors = await launch(page, "6,6;1,1;1,1;1,1;3,3");
	await takeTurn(page, "player-1", 12, "player-2");
	await takeTurn(page, "player-2", 2, "player-1");
	await roll(page, "player-1", 14);
	await endTurn(page, "player-2");
	await takeTurn(page, "player-2", 4, "player-1");
	await roll(page, "player-1", 20);
	await expect(page.locator('[data-player-id="player-1"]')).toHaveAttribute(
		"data-trapped",
		"false",
	);
	await expect(page.locator('[data-testid="command-deck"]')).toContainText("1,500 CR");
	expect(errors).toEqual([]);
});

for (const count of [3, 4] as const) {
	test(`launches a ${count}-player hotseat fleet`, async ({ page }) => {
		const errors = await launch(page, "1,1", count);
		await expect(page.locator(".standing")).toHaveCount(count);
		await roll(page, "player-1", 2);
		expect(errors).toEqual([]);
	});
}
