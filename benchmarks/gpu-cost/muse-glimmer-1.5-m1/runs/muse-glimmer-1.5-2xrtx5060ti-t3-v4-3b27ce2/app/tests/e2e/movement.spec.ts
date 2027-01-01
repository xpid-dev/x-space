import { expect, type Page, test } from "@playwright/test";

function trackErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launch(page: Page, dice?: string) {
	await page.goto(dice ? `/?dice=${dice}` : "/");
	await expect(page.getByRole("button", { name: /LAUNCH MISSION/i })).toBeVisible();
	await page.getByRole("button", { name: /LAUNCH MISSION/i }).click();
	await expect(page.locator(".board-grid")).toBeVisible();
}

function token(page: Page, playerId: number) {
	return page.locator(`.tile .ship-token[data-player-id="${playerId}"]`);
}

/** Roll, then wait for choreography to settle and assert the token position. */
function visibleButton(page: Page, name: RegExp) {
	return page.getByRole("button", { name }).filter({ visible: true });
}

async function rollAndExpect(page: Page, playerId: number, position: string) {
	await visibleButton(page, /ROLL DICE/i).click();
	await expect(token(page, playerId)).toHaveAttribute("data-position", position, { timeout: 5000 });
	await expect(visibleButton(page, /END TURN/i)).toBeEnabled();
}

test("setup is first, then movement and wrap-around with Earth payout", async ({
	page,
	browserName,
}, testInfo) => {
	void browserName;
	const errors = trackErrors(page);
	// P1: 3+4=7 warps to 21. P2: 2+2=4. P1: 6+6=12 -> 5 (crosses Earth, +200).
	await launch(page, "3,4;2,2;6,6");
	await expect(page.locator('[data-space="0"]')).toBeVisible();
	await rollAndExpect(page, 0, "21");
	await visibleButton(page, /END TURN/i).click();
	await rollAndExpect(page, 1, "4");
	await visibleButton(page, /END TURN/i).click();
	await rollAndExpect(page, 0, "5");
	await expect(page.locator(".command-deck").first()).toContainText(/1,700 CR/);
	expect(errors).toEqual([]);
	void testInfo;
});

test("wormhole Beta warps 21 -> 7 with Earth payout", async ({ page }) => {
	const errors = trackErrors(page);
	// P1: 6+5=11 -> 11. P2: 1+1=2. P1: 3+3=6 -> 17. P2: 1+2=3 -> 5.
	// P1: 2+2=4 -> 21 warp -> 7.
	await launch(page, "6,5;1,1;3,3;1,2;2,2");
	await rollAndExpect(page, 0, "11");
	await visibleButton(page, /END TURN/i).click();
	await rollAndExpect(page, 1, "2");
	await visibleButton(page, /END TURN/i).click();
	await rollAndExpect(page, 0, "17");
	await visibleButton(page, /END TURN/i).click();
	await rollAndExpect(page, 1, "5");
	await visibleButton(page, /END TURN/i).click();
	await rollAndExpect(page, 0, "7");
	expect(errors).toEqual([]);
});

test("black hole traps, failed roll stays, doubles escape", async ({ page }) => {
	const errors = trackErrors(page);
	// P1: 6+6=12 -> 12. P2: 1+1=2. P1: 1+1=2 -> 14 trap. P2: 1+2=3 -> 5.
	// P1: 1+2=3 trapped, stays. P2: 1+1=2 -> 7 warp -> 21. P1: 2+2 doubles -> 18.
	await launch(page, "6,6;1,1;1,1;1,2;1,2;1,1;2,2");
	await rollAndExpect(page, 0, "12");
	await visibleButton(page, /END TURN/i).click();
	await rollAndExpect(page, 1, "2");
	await visibleButton(page, /END TURN/i).click();
	await rollAndExpect(page, 0, "14");
	await expect(token(page, 0)).toHaveAttribute("data-trapped", "true");
	await visibleButton(page, /END TURN/i).click();
	await rollAndExpect(page, 1, "5");
	await visibleButton(page, /END TURN/i).click();
	await rollAndExpect(page, 0, "14");
	await visibleButton(page, /END TURN/i).click();
	await rollAndExpect(page, 1, "21");
	await visibleButton(page, /END TURN/i).click();
	await rollAndExpect(page, 0, "18");
	await expect(token(page, 0)).toHaveAttribute("data-trapped", "false");
	expect(errors).toEqual([]);
});

test("dice tumble is observable in normal motion", async ({ page }) => {
	const errors = trackErrors(page);
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await launch(page, "1,2");
	await visibleButton(page, /ROLL DICE/i).click();
	// The tumble must actually enter the animating state (no swallowed failure).
	// Two CommandDeck instances exist (desktop/mobile); only one is visible.
	await expect(
		page.locator(".die-scene[data-animating='true']").filter({ visible: true }).first(),
	).toBeVisible({ timeout: 2000 });
	await expect(token(page, 0)).toHaveAttribute("data-position", "3", { timeout: 5000 });
	expect(errors).toEqual([]);
});
