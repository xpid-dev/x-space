/**
 * Dispatch-log containment regression (M4-R2 QA-1).
 *
 * Mid/late-game the dispatch log used to escape its panel and paint over the
 * Command Deck's FLIGHT MANUAL / NEW GAME buttons: the nested ScrollArea sized
 * itself through `height: 100%` chains that never resolved against the
 * flex-resolved wrap (the deck Card is height:auto + max-h-full, so its
 * flex children's heights are indefinite for percentage resolution), leaving
 * the viewport unscrollable (scrollHeight === clientHeight) and the tail
 * unreadable. The log is now its own native scroll container; this spec pins
 * containment + scrollability + tail visibility after a long seeded match.
 *
 * Determinism: `?seed=20` (the growth/claims stream) with every prompt declined
 * keeps ownership empty, so no rent/liquidation prompts can interrupt the turn
 * loop. Reduced motion collapses the choreography so 12 turns fit the budget;
 * the defect is pure layout and independent of motion.
 */
import { expect, type Page, test } from "@playwright/test";
import { drainAuction } from "./auction-helpers";

const SETTLED = '[data-testid="board"][data-settled="true"]';
const SEED_GROWTH = 20;
const TURNS = 12;

async function launch(page: Page): Promise<void> {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto(`/?seed=${SEED_GROWTH}`);
	await page.getByTestId("crew-2").click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();
}

/** Acknowledge card draws and decline any economy prompt (keeps the match neutral). */
async function declinePromptIfPresent(page: Page): Promise<void> {
	const cardDialog = page.getByTestId("card-dialog");
	if (await cardDialog.isVisible().catch(() => false)) {
		await page.getByTestId("dialog-card-ack").click();
		return;
	}
	const dialog = page.locator('[data-testid="action-dialog"][data-state="open"]');
	if (!(await dialog.isVisible().catch(() => false))) {
		return;
	}
	const pass = page.getByTestId("dialog-pass");
	if (await pass.isVisible().catch(() => false)) {
		await pass.click();
		// M7: a passed buy prompt opens an Orbital Auction — drop out of it so the
		// sector stays unowned and the turn loop continues unchanged.
		await drainAuction(page);
	}
}

test("dispatch log stays contained, scrolls, and keeps the deck footer clean", async ({ page }) => {
	// M7: every declined claim now also runs an Orbital Auction drain (drop-out beats),
	// so the 12-turn loop needs more headroom than the default 30s budget under
	// parallel-worker load.
	test.setTimeout(60_000);
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});

	await launch(page);

	for (let turn = 0; turn < TURNS; turn += 1) {
		const cta = page.getByTestId("cta");
		await expect(cta).toContainText("ROLL DICE");
		await cta.click();
		await expect(page.locator(SETTLED)).toBeVisible();
		await declinePromptIfPresent(page);
		await expect(cta).toContainText("END TURN");
		await cta.click();
	}

	const log = page.getByTestId("dispatch-log");
	await expect(log).toBeVisible();

	// The regression scenario must actually be exercised: the buffered tail has to
	// overflow the panel, otherwise the assertions below would be vacuous.
	const overflow = await log.evaluate((el) => el.scrollHeight > el.clientHeight);
	expect(overflow, "log did not overflow — raise TURNS or inspect the layout").toBe(true);

	// Containment mechanism: the log box is its own scroll container (native
	// overflow on the flex-resolved box), so it scrolls instead of escaping.
	const overflowY = await log.evaluate((el) => getComputedStyle(el).overflowY);
	expect(["auto", "scroll"]).toContain(overflowY);

	const geometry = await page.evaluate(() => {
		const logEl = document.querySelector('[data-testid="dispatch-log"]');
		const helpButton = document.querySelector('[data-testid="help-button"]');
		const newGameButton = document.querySelector('[data-testid="new-game"]');
		const lines = [...document.querySelectorAll(".log-line")];
		if (!logEl || !helpButton || !newGameButton) {
			throw new Error("dispatch log or deck footer buttons missing");
		}
		const logRect = logEl.getBoundingClientRect();
		const intersects = (a: DOMRect, b: DOMRect): boolean =>
			a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
		const footRects = [helpButton, newGameButton].map((b) => b.getBoundingClientRect());
		const last = lines[lines.length - 1]?.getBoundingClientRect();
		return {
			lineCount: lines.length,
			overlapsFooter: lines.some((l) =>
				footRects.some((f) => intersects(l.getBoundingClientRect(), f)),
			),
			// Auto-scroll pins the tail: the newest line sits inside the log box.
			lastLineInsideLog:
				last !== undefined && last.bottom <= logRect.bottom + 1 && last.top >= logRect.top - 1,
			logBottomAboveFooter: logRect.bottom <= Math.min(...footRects.map((f) => f.top)) + 1,
		};
	});

	expect(geometry.lineCount, "log lines missing after 12 turns").toBeGreaterThan(10);
	expect(geometry.overlapsFooter, "log lines paint over the deck footer buttons").toBe(false);
	expect(geometry.lastLineInsideLog, "newest log line is not visible in the log box").toBe(true);
	expect(geometry.logBottomAboveFooter, "log box overlaps the deck footer").toBe(true);
	expect(errors).toEqual([]);
});
