/**
 * QA-1 regression (M1 remediation): board geometry must be a pure function
 * of the viewport. Turn handoff, dice flight, and dispatch-log accumulation
 * used to rescale the whole board on portrait viewports because (a) the
 * primary CTA row collapsed while choreography ran and (b) the content-sized
 * Command Deck grew with every log entry. These tests drive two full turn
 * cycles and pin:
 *
 *   - `[data-board-area]` height is identical pre-roll, mid-flight, after
 *     settle, and after handoff (layout boxes via offsetHeight — immune to
 *     the screen-enter transform, same convention as geometry.ts).
 *   - The CTA row keeps its >=44px space with a rendered (disabled) button
 *     while dice are in flight.
 *
 * Determinism again comes from the `window.__xspace` seam; roll() sets
 * `busy` synchronously, so a double-rAF sample lands squarely inside the
 * (>=650ms) dice beat with the DOM already flushed.
 */
import { expect, type Page, test } from "@playwright/test";
import type { XSpaceSeam } from "../../src/lib/stores/test-seam";

type SeamWindow = Window & { __xspace?: XSpaceSeam };

interface LayoutSample {
	areaHeight: number;
	ctaHeight: number;
	ctaHasButton: boolean;
	ctaDisabled: boolean;
}

function collectErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function sampleLayout(page: Page): Promise<LayoutSample> {
	return page.evaluate(() => {
		const area = document.querySelector<HTMLElement>("[data-board-area]");
		const slot = document.querySelector<HTMLElement>("[data-cta-slot]");
		const button = slot?.querySelector("button") ?? null;
		return {
			areaHeight: area?.offsetHeight ?? 0,
			ctaHeight: slot?.offsetHeight ?? 0,
			ctaHasButton: button !== null,
			ctaDisabled: button?.hasAttribute("disabled") ?? false,
		};
	});
}

async function launch(page: Page): Promise<string[]> {
	const errors = collectErrors(page);
	await page.goto("/");
	await expect(page.locator("[data-setup-screen]")).toBeVisible();
	await page.getByRole("button", { name: /launch mission/i }).click();
	await expect(page.locator("[data-board]")).toBeVisible();
	await expect(page.locator("[data-board]")).toHaveAttribute("data-settled", "true");
	return errors;
}

async function settle(page: Page): Promise<void> {
	await expect(page.locator("[data-board]")).toHaveAttribute("data-settled", "true", {
		timeout: 8000,
	});
}

test("board geometry and CTA space stay stable across roll, flight, and handoff", async ({
	page,
}) => {
	const errors = await launch(page);

	const idle = await sampleLayout(page);
	expect(idle.areaHeight).toBeGreaterThan(40);
	expect(idle.ctaHeight).toBeGreaterThanOrEqual(44);
	expect(idle.ctaHasButton).toBe(true);
	expect(idle.ctaDisabled).toBe(false);

	// Two full turn cycles: each roll adds dispatch-log entries and each
	// handoff rotates the commander — neither may move the board.
	for (let turn = 0; turn < 2; turn += 1) {
		await page.evaluate(() => {
			const seam = (window as SeamWindow).__xspace;
			seam?.forceDice([1, 2]);
			seam?.roll();
		});
		// Let Svelte flush the busy state, then sample inside the dice beat.
		await page.evaluate(
			() =>
				new Promise<void>((resolve) => {
					requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
				}),
		);
		await expect(page.locator("[data-board]")).toHaveAttribute("data-settled", "false");
		const midFlight = await sampleLayout(page);
		// The primary CTA keeps its space in place while inputs are gated.
		expect(midFlight.ctaHasButton).toBe(true);
		expect(midFlight.ctaDisabled).toBe(true);
		expect(midFlight.ctaHeight).toBe(idle.ctaHeight);

		await settle(page);
		const settled = await sampleLayout(page);
		expect(Math.abs(settled.areaHeight - idle.areaHeight)).toBeLessThanOrEqual(1);

		await page.evaluate(() => (window as SeamWindow).__xspace?.endTurn());
		const handedOff = await sampleLayout(page);
		expect(Math.abs(handedOff.areaHeight - idle.areaHeight)).toBeLessThanOrEqual(1);
		expect(handedOff.ctaHasButton).toBe(true);
		expect(handedOff.ctaDisabled).toBe(false);
	}

	// The log now holds many entries; the board must still equal the base box.
	const final = await sampleLayout(page);
	expect(Math.abs(final.areaHeight - idle.areaHeight)).toBeLessThanOrEqual(1);
	expect(errors).toEqual([]);
});
