import { createRequire } from "node:module";
import { expect, type Locator, type Page, test } from "@playwright/test";
import {
	auctionDialog,
	boot,
	cardDialog,
	dialog,
	graphicsDiagnostics,
	graphicsMode,
	queueDice,
	rollSettled,
	setCredits,
	setNextCardDraws,
	setOwnership,
	setPosition,
	settleAnimations,
	startMatch,
	trackErrors,
} from "./helpers";

/**
 * M8 accessibility sweep (docs/9-milestone-hardening.md §Verification):
 * every screen and dialog at 1440×900, 768×1024 and 390×844, gated on
 *
 *  - axe-core: zero critical/serious violations on the whole document,
 *  - no horizontal overflow (scrollWidth ≤ clientWidth),
 *  - focus moves inside dialogs when they open,
 *  - every visible interactive target ≥ 44×44 CSS px on coarse pointers
 *    (measured with computed style so entry transforms can't skew it),
 *  - zero console errors / uncaught page errors (trackErrors).
 *
 * Each viewport is its own test so a failure localises to one device class
 * and every test stays well inside the 30s budget.
 */

const require = createRequire(import.meta.url);
const AXE_PATH = require.resolve("axe-core");

const VIEWPORTS = [
	{ label: "desktop 1440×900", width: 1440, height: 900 },
	{ label: "tablet 768×1024", width: 768, height: 1024 },
	{ label: "phone 390×844", width: 390, height: 844 },
] as const;

interface AxeViolation {
	id: string;
	impact: string | undefined;
	nodes: number;
	/** First failing node's HTML + check messages — makes failures self-diagnosing. */
	detail: string;
}

async function injectAxe(page: Page): Promise<void> {
	await page.addScriptTag({ path: AXE_PATH });
}

async function axeScan(page: Page): Promise<AxeViolation[]> {
	return page.evaluate(async () => {
		const w = window as unknown as {
			axe?: {
				run: (
					el: Element | Document,
					opts: object,
				) => Promise<{
					violations: {
						id: string;
						impact?: string;
						nodes: { html?: string; any: { message: string }[] }[];
					}[];
				}>;
			};
		};
		if (!w.axe) throw new Error("axe-core was not injected");
		const results = await w.axe.run(document, {});
		return results.violations.map((v) => {
			const first = v.nodes[0];
			return {
				id: v.id,
				impact: v.impact,
				nodes: v.nodes.length,
				detail: first ? `${first.html ?? "?"} — ${first.any.map((c) => c.message).join("; ")}` : "",
			};
		});
	});
}

/** Audit one rendered surface: axe severity, overflow, and (coarse) touch floor. */
async function auditSurface(page: Page, label: string): Promise<void> {
	await settleAnimations(page);

	const violations = await axeScan(page);
	const severe = violations.filter((v) => v.impact === "critical" || v.impact === "serious");
	expect(severe, `${label}: axe critical/serious violations`).toEqual([]);

	const overflow = await page.evaluate(() => ({
		scrollWidth: document.documentElement.scrollWidth,
		clientWidth: document.documentElement.clientWidth,
	}));
	expect(
		overflow.scrollWidth,
		`${label}: no horizontal overflow (scroll ${String(overflow.scrollWidth)} ≤ client ${String(overflow.clientWidth)})`,
	).toBeLessThanOrEqual(overflow.clientWidth + 1);

	// The 44px floor is a touch-device requirement; fine-pointer desktops keep
	// the denser 36px HUD icons, so gate on the device's pointer capability.
	const coarse = await page.evaluate(() => matchMedia("(pointer: coarse)").matches);
	if (coarse) {
		const small = await page.evaluate(() => {
			const out: { id: string; w: number; h: number }[] = [];
			const els = document.querySelectorAll(
				"button, input, select, textarea, a, [role='radio'], [role='switch'], [role='button']",
			);
			for (const el of els) {
				const cs = getComputedStyle(el);
				if (cs.visibility === "hidden" || cs.display === "none") continue;
				const rect = el.getBoundingClientRect();
				if (rect.width === 0 || rect.height === 0) continue;
				const w = parseFloat(cs.width);
				const h = parseFloat(cs.height);
				if (w < 44 || h < 44) {
					// A positioned ::before/::after with explicit ≥44×44 used
					// dimensions is a hit-area expander — the standard touch-target
					// pattern: the tappable area covers the control even though the
					// visual glyph stays small (e.g. the 36×20 modifier switch).
					const expands = ["::before", "::after"].some((pseudo) => {
						const pcs = getComputedStyle(el, pseudo);
						if (pcs.position !== "absolute" && pcs.position !== "fixed") return false;
						return parseFloat(pcs.width) >= 44 && parseFloat(pcs.height) >= 44;
					});
					if (!expands) {
						out.push({
							id: el.getAttribute("data-testid") ?? el.getAttribute("aria-label") ?? el.tagName,
							w: Math.round(w * 10) / 10,
							h: Math.round(h * 10) / 10,
						});
					}
				}
			}
			return out;
		});
		expect(small, `${label}: interactive targets below 44×44 on coarse pointer`).toEqual([]);
	}
}

/** Bits UI dialogs move focus into the dialog on open — assert it lands inside. */
async function expectFocusInside(container: Locator, label: string): Promise<void> {
	// Poll: bits UI focuses the dialog content asynchronously after mount.
	await expect
		.poll(async () => container.evaluate((el) => el.contains(document.activeElement)), {
			message: `${label}: focus must move inside the dialog`,
			timeout: 3_000,
		})
		.toBe(true);
}

const composeTrade = (page: Page) => page.locator("[data-testid='trade-compose-dialog']");

test.describe("accessibility sweep", () => {
	for (const vp of VIEWPORTS) {
		test(`setup screen + help overlay · ${vp.label}`, async ({ page }) => {
			const errors = trackErrors(page);
			await boot(page);
			await page.setViewportSize({ width: vp.width, height: vp.height });
			await injectAxe(page);

			await auditSurface(page, `setup · ${vp.label}`);

			await page.getByTestId("setup-help").click();
			await expect(page.getByTestId("help-screen")).toBeVisible();
			await auditSurface(page, `help · ${vp.label}`);
			await page.getByRole("button", { name: "Close help" }).click();
			await expect(page.getByTestId("help-screen")).toHaveCount(0);

			expect(errors).toEqual([]);
		});

		test(`board surfaces (board, help, trade, inspector) · ${vp.label}`, async ({ page }) => {
			const errors = trackErrors(page);
			await boot(page);
			await page.setViewportSize({ width: vp.width, height: vp.height });
			await startMatch(page, 2);
			await injectAxe(page);
			await settleAnimations(page);

			await auditSurface(page, `board · ${vp.label}`);

			// Help overlay opened from the board HUD.
			await page.getByTestId("hud-help").click();
			await expect(page.getByTestId("help-screen")).toBeVisible();
			await auditSurface(page, `board help · ${vp.label}`);
			await page.getByRole("button", { name: "Close help" }).click();
			await expect(page.getByTestId("help-screen")).toHaveCount(0);

			// Trade proposal composer (opens/closes without consuming the turn).
			await page.getByTestId("trade-button").click();
			await expect(composeTrade(page)).toBeVisible();
			await expectFocusInside(composeTrade(page), `trade compose · ${vp.label}`);
			await auditSurface(page, `trade compose · ${vp.label}`);
			await composeTrade(page).getByRole("button", { name: "Cancel" }).click();
			await expect(composeTrade(page)).toHaveCount(0);

			// Property inspector: click a tile, audit the anchored panel, Escape.
			await page.locator('[data-space="2"]').click();
			await expect(page.getByTestId("tile-inspector")).toBeVisible();
			await auditSurface(page, `inspector · ${vp.label}`);
			await page.keyboard.press("Escape");
			await expect(page.getByTestId("tile-inspector")).toHaveCount(0);

			expect(errors).toEqual([]);
		});

		test(`landing prompts (buy, upgrade, auction, card) · ${vp.label}`, async ({ page }) => {
			const errors = trackErrors(page);
			await boot(page);
			await page.setViewportSize({ width: vp.width, height: vp.height });
			await startMatch(page, 2);
			await injectAxe(page);

			// BUY: Earth → roll 2 → Venus (unclaimed, 100 cr).
			await setPosition(page, "p1", 0);
			await queueDice(page, [[1, 1]]);
			await rollSettled(page);
			await expect(dialog(page)).toBeVisible();
			await expectFocusInside(dialog(page), `buy · ${vp.label}`);
			await auditSurface(page, `buy · ${vp.label}`);
			await dialog(page).getByRole("button", { name: "Buy · 100 cr" }).click();
			await page.getByRole("button", { name: "End Turn" }).click();

			// Hotseat alternation: p2 rolls onto p1's Venus — silent rent, no prompt.
			const p2Pass = async (): Promise<void> => {
				await setPosition(page, "p2", 0);
				await queueDice(page, [[1, 1]]);
				await rollSettled(page);
				await page.getByRole("button", { name: "End Turn" }).click();
			};
			await p2Pass();

			// UPGRADE: p1 lands on its own Venus → build prompt persists → Done.
			await setPosition(page, "p1", 0);
			await queueDice(page, [[1, 1]]);
			await rollSettled(page);
			await expect(dialog(page)).toBeVisible();
			await expectFocusInside(dialog(page), `upgrade · ${vp.label}`);
			await auditSurface(page, `upgrade · ${vp.label}`);
			await dialog(page)
				.getByRole("button", { name: /Build Outpost · 100 cr/ })
				.click();
			await dialog(page).getByRole("button", { name: "Done" }).click();
			await expect(dialog(page)).toHaveCount(0);
			await page.getByRole("button", { name: "End Turn" }).click();
			await p2Pass();

			// AUCTION: p1 → Mars (5, unclaimed) → Pass → Orbital Auction → drop-out.
			await setPosition(page, "p1", 3);
			await queueDice(page, [[1, 1]]);
			await rollSettled(page);
			await expect(dialog(page)).toBeVisible();
			await dialog(page).getByRole("button", { name: "Pass" }).click();
			await expect(auctionDialog(page)).toBeVisible();
			await expectFocusInside(auctionDialog(page), `auction · ${vp.label}`);
			await auditSurface(page, `auction · ${vp.label}`);
			await auctionDialog(page).getByTestId("auction-drop").click();
			await expect(auctionDialog(page)).toHaveCount(0);
			await page.getByRole("button", { name: "End Turn" }).click();
			await p2Pass();

			// CARD: p1 → Cosmic Anomaly (18) with a forced benign draw.
			await setNextCardDraws(page, "anomaly", ["anomaly-stellar-nursery"]);
			await setPosition(page, "p1", 15);
			await queueDice(page, [[1, 2]]);
			await rollSettled(page);
			await expect(cardDialog(page)).toBeVisible();
			await expectFocusInside(cardDialog(page), `card · ${vp.label}`);
			await auditSurface(page, `card · ${vp.label}`);
			await cardDialog(page).getByRole("button", { name: "Continue" }).click();
			await expect(page.getByRole("button", { name: "End Turn" })).toBeVisible();

			expect(errors).toEqual([]);
		});

		test(`debt → liquidation → victory · ${vp.label}`, async ({ page }) => {
			const errors = trackErrors(page);
			await boot(page);
			await page.setViewportSize({ width: vp.width, height: vp.height });
			await startMatch(page, 2);
			await injectAxe(page);

			// p1 owns Venus but cannot cover a 200 cr anomaly fee.
			await setOwnership(page, "p1", [{ index: 2 }]);
			await setCredits(page, "p1", 30);
			await setNextCardDraws(page, "anomaly", ["anomaly-antimatter-cascade"]);
			await setPosition(page, "p1", 15);
			await queueDice(page, [[1, 2]]);
			await rollSettled(page);

			await expect(cardDialog(page)).toBeVisible();
			await cardDialog(page).getByRole("button", { name: "Continue" }).click();

			// The card fee created debt: the liquidation dialog takes over.
			await expect(dialog(page)).toBeVisible();
			await expect(page.getByText("Debt Default")).toBeVisible();
			await expectFocusInside(dialog(page), `liquidation · ${vp.label}`);
			await auditSurface(page, `liquidation · ${vp.label}`);
			await page.getByRole("button", { name: "Declare Bankruptcy" }).click();

			const victory = page.getByRole("dialog", { name: "Victory" });
			await expect(victory).toBeVisible();
			await expectFocusInside(victory, `victory · ${vp.label}`);
			await auditSurface(page, `victory · ${vp.label}`);

			expect(errors).toEqual([]);
		});
	}

	test("reduced motion forces classic graphics and stops infinite animation", async ({ page }) => {
		const errors = trackErrors(page);
		await page.emulateMedia({ reducedMotion: "reduce" });
		await boot(page);

		// The graphics store resolves to classic and starts no rAF loops.
		expect(await graphicsMode(page)).toBe("classic");
		expect((await graphicsDiagnostics(page))?.loops).toBe(0);

		const infiniteOnSetup = await page.evaluate(
			() =>
				document
					.getAnimations()
					.filter((a) => a.effect !== null && a.effect.getTiming().iterations === Infinity).length,
		);
		expect(infiniteOnSetup, "no infinite CSS animations on setup under reduced motion").toBe(0);

		await startMatch(page, 2);
		await settleAnimations(page);
		expect(await graphicsMode(page)).toBe("classic");
		expect((await graphicsDiagnostics(page))?.loops).toBe(0);
		const infiniteOnBoard = await page.evaluate(
			() =>
				document
					.getAnimations()
					.filter((a) => a.effect !== null && a.effect.getTiming().iterations === Infinity).length,
		);
		expect(infiniteOnBoard, "no infinite CSS animations on the board under reduced motion").toBe(0);

		expect(errors).toEqual([]);
	});
});
