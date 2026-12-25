import { expect, test } from "@playwright/test";
import { expectNoPageErrors, trackPageErrors } from "./hardeningHelpers";
import { queueDice, startGame } from "./helpers";

test.beforeEach(({ page }) => trackPageErrors(page));
test.afterEach(({ page }) => expectNoPageErrors(page));

test("prefers-reduced-motion disables dialog animations and Web Animations", async ({ page }) => {
	await page.addInitScript(() => {
		const original = Element.prototype.animate;
		const stats = { calls: 0 };
		(window as Window & { __waapiProbe?: { calls: number } }).__waapiProbe = stats;
		Element.prototype.animate = function (
			this: Element,
			keyframes: Keyframe[] | PropertyIndexedKeyframes | null,
			options?: number | KeyframeAnimationOptions,
		) {
			stats.calls += 1;
			return original.call(this, keyframes, options);
		};
	});
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/");
	await expect(page.locator('[data-testid="graphics-toggle"]')).toBeDisabled();
	await startGame(page, 2);
	await expect(page.locator('[data-testid="space-backdrop"]')).toHaveCount(0);
	await queueDice(page, [[1, 1]]);
	await page.locator('[data-testid="roll-button"]').click();
	await expect(page.locator('[data-testid="buy-dialog"]')).toBeVisible();
	const motion = await page.evaluate(() => {
		const dialog = document.querySelector<HTMLElement>('[data-testid="buy-dialog"]');
		const overlay = document.querySelector<HTMLElement>('[data-slot="dialog-overlay"]');
		return {
			dialogAnimation: dialog ? getComputedStyle(dialog).animationName : "missing",
			overlayAnimation: overlay ? getComputedStyle(overlay).animationName : "missing",
			animations: document.getAnimations().length,
			waapiCalls:
				(window as Window & { __waapiProbe?: { calls: number } }).__waapiProbe?.calls ?? -1,
		};
	});
	expect(motion.dialogAnimation).toBe("none");
	expect(motion.overlayAnimation).toBe("none");
	expect(motion.animations).toBe(0);
	expect(motion.waapiCalls).toBe(0);
	await page.locator('[data-testid="buy-pass"]').click();
	await expect(page.locator('[data-testid="auction-dialog"]')).toBeVisible();
	const auctionMotion = await page.locator('[data-testid="auction-dialog"]').evaluate((el) => ({
		animation: getComputedStyle(el).animationName,
		animations: el.getAnimations().length,
	}));
	expect(auctionMotion).toEqual({ animation: "none", animations: 0 });
	await page.locator('[data-testid="auction-drop"]').click();
});

test("rapid mode toggles, help, and New Game resets leave no rAF loops or errors", async ({
	page,
}) => {
	await page.addInitScript(() => {
		const nativeRaf = window.requestAnimationFrame.bind(window);
		const nativeCancel = window.cancelAnimationFrame.bind(window);
		const pending = new Set<number>();
		window.requestAnimationFrame = (callback) => {
			const id = nativeRaf((time) => {
				pending.delete(id);
				callback(time);
			});
			pending.add(id);
			return id;
		};
		window.cancelAnimationFrame = (id) => {
			pending.delete(id);
			nativeCancel(id);
		};
		(window as Window & { __hardeningRaf?: { pending: () => number } }).__hardeningRaf = {
			pending: () => pending.size,
		};
	});
	await page.goto("/");
	for (let cycle = 0; cycle < 3; cycle += 1) {
		await startGame(page, 2);
		const toggle = page.locator('[data-testid="graphics-toggle"]');
		if (await toggle.isEnabled()) {
			await toggle.click();
			await toggle.click();
		}
		await page.locator('[data-testid="help-button"]').click();
		await expect(page.locator('[data-testid="help-screen"]')).toBeVisible();
		await page.locator('[data-testid="help-close"]').click();
		await expect(page.locator('[data-testid="help-screen"]')).toHaveCount(0);
		await page.locator('[data-testid="new-game-button"]').click();
		await expect(page.locator('[data-screen="setup"]')).toBeVisible();
	}
	await expect
		.poll(async () =>
			page.evaluate(
				() =>
					(
						window as Window & { __hardeningRaf?: { pending: () => number } }
					).__hardeningRaf?.pending() ?? -1,
			),
		)
		.toBe(0);
});
