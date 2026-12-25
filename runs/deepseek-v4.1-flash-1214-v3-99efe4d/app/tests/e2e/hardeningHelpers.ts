import { expect, type Page } from "@playwright/test";

const errorsByPage = new WeakMap<Page, string[]>();

export function trackPageErrors(page: Page): void {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	errorsByPage.set(page, errors);
}

export function expectNoPageErrors(page: Page): void {
	expect(errorsByPage.get(page) ?? []).toEqual([]);
}

export async function expectNoHorizontalOverflow(page: Page): Promise<void> {
	const metrics = await page.evaluate(() => ({
		doc: document.documentElement.scrollWidth,
		body: document.body.scrollWidth,
		width: window.innerWidth,
	}));
	expect(metrics.doc).toBeLessThanOrEqual(metrics.width + 1);
	expect(metrics.body).toBeLessThanOrEqual(metrics.width + 1);
}

export async function expectTouchTargets(page: Page, scope: string): Promise<void> {
	const undersized = await page.evaluate((selector) => {
		const root = selector === "body" ? document.body : document.querySelector(selector);
		if (!root) return [{ label: `missing scope ${selector}`, width: 0, height: 0 }];
		const nodes = root.querySelectorAll<HTMLElement>(
			'button, a[href], select, input:not([type="checkbox"]):not([type="radio"]), [role="button"], label:has(input[type="checkbox"])',
		);
		const bad: { label: string; width: number; height: number }[] = [];
		for (const node of nodes) {
			const rect = node.getBoundingClientRect();
			const style = getComputedStyle(node);
			if (rect.width === 0 || rect.height === 0 || style.visibility === "hidden") continue;
			if (rect.width < 44 - 0.5 || rect.height < 44 - 0.5) {
				bad.push({
					label: (
						node.getAttribute("data-testid") ??
						node.getAttribute("aria-label") ??
						node.textContent ??
						node.tagName
					)
						.trim()
						.slice(0, 48),
					width: Math.round(rect.width * 10) / 10,
					height: Math.round(rect.height * 10) / 10,
				});
			}
		}
		return bad;
	}, scope);
	expect(undersized, `undersized touch targets in ${scope}`).toEqual([]);
}

export async function waitForMotionSettled(page: Page, selector: string): Promise<void> {
	await expect
		.poll(() =>
			page.evaluate((target) => {
				const el = document.querySelector(target);
				if (!el) return true;
				return el.getAnimations().every((animation) => animation.playState !== "running");
			}, selector),
		)
		.toBe(true);
}

export async function expectDialogSemantics(page: Page, testId: string): Promise<void> {
	await expect(page.locator(`[data-testid="${testId}"]`)).toBeVisible();
	await waitForMotionSettled(page, `[data-testid="${testId}"]`);
	const metrics = await page.evaluate((id) => {
		const el = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
		if (!el) return null;
		const rect = el.getBoundingClientRect();
		const labelledBy = el.getAttribute("aria-labelledby");
		const label = labelledBy ? document.getElementById(labelledBy)?.textContent?.trim() : "";
		const style = getComputedStyle(el);
		return {
			role: el.getAttribute("role"),
			ariaModal: el.getAttribute("aria-modal"),
			label: label ?? "",
			left: rect.left,
			top: rect.top,
			right: rect.right,
			bottom: rect.bottom,
			scrollWidth: el.scrollWidth,
			clientWidth: el.clientWidth,
			animationName: style.animationName,
			innerWidth: window.innerWidth,
			innerHeight: window.innerHeight,
		};
	}, testId);
	expect(metrics, `dialog ${testId}`).not.toBeNull();
	if (!metrics) return;
	expect(metrics.role, `${testId} role`).toBe("dialog");
	expect(metrics.ariaModal, `${testId} aria-modal`).toBe("true");
	expect(metrics.label.length, `${testId} accessible name`).toBeGreaterThan(0);
	expect(metrics.left, `${testId} left`).toBeGreaterThanOrEqual(-1);
	expect(metrics.top, `${testId} top`).toBeGreaterThanOrEqual(-1);
	expect(metrics.right, `${testId} right`).toBeLessThanOrEqual(metrics.innerWidth + 1);
	expect(metrics.bottom, `${testId} bottom`).toBeLessThanOrEqual(metrics.innerHeight + 1);
	expect(metrics.scrollWidth, `${testId} horizontal content overflow`).toBeLessThanOrEqual(
		metrics.clientWidth + 1,
	);
}

export async function expectFocusTrapped(page: Page, selector: string, presses = 5): Promise<void> {
	const activeInside = () =>
		page.evaluate((target) => {
			const dialog = document.querySelector(target);
			return !!dialog && dialog.contains(document.activeElement);
		}, selector);
	await expect.poll(activeInside).toBe(true);
	for (let index = 0; index < presses; index += 1) {
		await page.keyboard.press("Tab");
		expect(await activeInside(), `${selector} focus after Tab ${index + 1}`).toBe(true);
	}
}
