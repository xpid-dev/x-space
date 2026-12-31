import { expect, type Page, test } from "@playwright/test";

/**
 * Milestone 1 movement E2E: setup → board flow, seeded dice rolls, wrap-around
 * with the Earth grant, both wormhole directions, and the Black Hole capture
 * economy. Every spec runs in both the desktop and mobile (390x844) projects.
 *
 * Determinism seam: `/?xspace-test` installs `window.__xspace` with
 * `seedDice`/`placePlayer`/`snapshot`; `reducedMotion: "reduce"` collapses the
 * choreography so settled state is observable without blind sleeps.
 */

interface Snapshot {
	readonly players: readonly {
		readonly name: string;
		readonly position: number;
		readonly credits: number;
		readonly inBlackHole: boolean;
		readonly blackHoleTurns: number;
	}[];
	readonly currentPlayerIndex: number;
	readonly phase: string;
	readonly round: number;
	readonly lastRoll: { readonly faces: readonly number[]; readonly total: number } | null;
}

function trackErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launch(page: Page, seats: 2 | 3 | 4): Promise<string[]> {
	const errors = trackErrors(page);
	await page.goto("/?xspace-test");
	await expect(page.getByTestId("launch-mission")).toBeVisible();
	await page.getByTestId(`seat-${seats}`).click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("roll-dice")).toBeVisible();
	return errors;
}

async function snapshot(page: Page): Promise<Snapshot> {
	return page.evaluate(() => {
		const hook = window.__xspace;
		if (!hook) throw new Error("test hook missing");
		return hook.snapshot();
	});
}

async function seed(page: Page, faces: number[]): Promise<void> {
	await page.evaluate((dice) => window.__xspace?.seedDice(dice), faces);
}

async function seat(page: Page, playerIndex: number, space: number): Promise<void> {
	await page.evaluate(([index, tile]) => window.__xspace?.placePlayer(index, tile), [
		playerIndex,
		space,
	] as const);
}

test.use({ reducedMotion: "reduce" });

test("setup screen launches a match and the board renders", async ({ page }) => {
	const errors = await launch(page, 3);
	const snap = await snapshot(page);
	expect(snap.players).toHaveLength(3);
	expect(snap.phase).toBe("awaiting-roll");
	expect(snap.currentPlayerIndex).toBe(0);
	await expect(page.locator("[data-token-pos]").first()).toBeVisible();
	expect(errors).toEqual([]);
});

test("seat card 1 clamps to the 2-seat minimum and launch always starts a valid match", async ({
	page,
}) => {
	// QA-2/REV-1 regression: card 1 used to select an out-of-range 1-seat
	// fleet (unchecked `(index + 1) as 2 | 3 | 4` cast), so LAUNCH MISSION
	// threw RangeError inside the click handler — the board never appeared
	// and the CTA looked dead. The selection must stay inside 2–4.
	const errors = trackErrors(page);
	await page.goto("/?xspace-test");
	await expect(page.getByTestId("launch-mission")).toBeVisible();
	await page.getByTestId("seat-1").click();
	// No half-state: both first roster cards pressed, later ones not, and the
	// matching seat-count chip active.
	await expect(page.getByTestId("seat-1")).toHaveAttribute("aria-pressed", "true");
	await expect(page.getByTestId("seat-2")).toHaveAttribute("aria-pressed", "true");
	await expect(page.getByTestId("seat-3")).toHaveAttribute("aria-pressed", "false");
	await expect(page.getByTestId("seat-4")).toHaveAttribute("aria-pressed", "false");
	await expect(page.getByRole("button", { name: "2 SEATS" })).toHaveAttribute(
		"aria-pressed",
		"true",
	);
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("roll-dice")).toBeVisible();
	const snap = await snapshot(page);
	expect(snap.players).toHaveLength(2);
	expect(snap.phase).toBe("awaiting-roll");
	expect(errors).toEqual([]);
});

test("seeded roll advances the ship and settles the token position", async ({ page }) => {
	const errors = await launch(page, 2);
	await seed(page, [2, 3]); // 0 → 5
	await page.getByTestId("roll-dice").click();
	const snap = await snapshot(page);
	expect(snap.players[0]?.position).toBe(5);
	expect(snap.lastRoll?.total).toBe(5);
	expect(snap.phase).toBe("awaiting-end");
	await expect(page.locator('[data-token-pos="5"]').first()).toBeVisible();
	await page.getByTestId("end-turn").click();
	await expect(page.getByTestId("roll-dice")).toBeVisible();
	const afterTurn = await snapshot(page);
	expect(afterTurn.currentPlayerIndex).toBe(1);
	expect(errors).toEqual([]);
});

test("wrap-around across Earth pays the grant exactly once", async ({ page }) => {
	const errors = await launch(page, 2);
	await seat(page, 0, 26);
	await seed(page, [2, 2]); // doubles, 26 + 4 = 30 → 2
	await page.getByTestId("roll-dice").click();
	const snap = await snapshot(page);
	expect(snap.players[0]?.position).toBe(2);
	expect(snap.players[0]?.credits).toBe(1500 + 200);
	await expect(page.locator(".dispatch-list")).toContainText("Earth flyby");
	expect(errors).toEqual([]);
});

test("wormhole 7 → 21 warps without an Earth grant", async ({ page }) => {
	const errors = await launch(page, 2);
	await seat(page, 0, 4);
	await seed(page, [2, 1]); // 4 + 3 = 7 → warp to 21
	await page.getByTestId("roll-dice").click();
	const snap = await snapshot(page);
	expect(snap.players[0]?.position).toBe(21);
	expect(snap.players[0]?.credits).toBe(1500);
	await expect(page.locator(".dispatch-list")).toContainText("Wormhole Alpha");
	expect(errors).toEqual([]);
});

test("wormhole 21 → 7 passes Earth and pays the grant once", async ({ page }) => {
	const errors = await launch(page, 2);
	await seat(page, 0, 18);
	await seed(page, [1, 2]); // 18 + 3 = 21 → warp to 7 (crosses Earth)
	await page.getByTestId("roll-dice").click();
	const snap = await snapshot(page);
	expect(snap.players[0]?.position).toBe(7);
	expect(snap.players[0]?.credits).toBe(1500 + 200);
	expect(errors).toEqual([]);
});

test("Black Hole capture traps the ship; burning fuel releases it in place", async ({ page }) => {
	const errors = await launch(page, 2);
	await seat(page, 0, 11);
	await seed(page, [1, 2]); // 11 + 3 = 14 → captured
	await page.getByTestId("roll-dice").click();
	let snap = await snapshot(page);
	expect(snap.players[0]?.position).toBe(14);
	expect(snap.players[0]?.inBlackHole).toBe(true);
	await page.getByTestId("end-turn").click();

	// Player 1 takes a turn.
	await seed(page, [1, 2]);
	await page.getByTestId("roll-dice").click();
	await page.getByTestId("end-turn").click();

	// Player 0 rolls non-doubles while trapped: held, fuel decision.
	await seed(page, [3, 4]);
	await page.getByTestId("roll-dice").click();
	snap = await snapshot(page);
	expect(snap.phase).toBe("awaiting-fuel");
	expect(snap.players[0]?.position).toBe(14);
	expect(snap.players[0]?.blackHoleTurns).toBe(1);

	await page.getByTestId("burn-fuel").click();
	snap = await snapshot(page);
	expect(snap.players[0]?.inBlackHole).toBe(false);
	expect(snap.players[0]?.position).toBe(14);
	expect(snap.players[0]?.credits).toBe(1500 - 50);
	expect(snap.phase).toBe("awaiting-end");
	await page.getByTestId("end-turn").click();
	expect(errors).toEqual([]);
});

test("doubles release a trapped ship and move it the same turn", async ({ page }) => {
	const errors = await launch(page, 2);
	await seat(page, 0, 11);
	await seed(page, [1, 2]); // 11 + 3 = 14 → captured
	await page.getByTestId("roll-dice").click();
	await page.getByTestId("end-turn").click();
	await seed(page, [1, 2]); // player 1 moves
	await page.getByTestId("roll-dice").click();
	await page.getByTestId("end-turn").click();

	await seed(page, [2, 2]); // doubles → released, 14 + 4 = 18
	await page.getByTestId("roll-dice").click();
	const snap = await snapshot(page);
	expect(snap.players[0]?.inBlackHole).toBe(false);
	expect(snap.players[0]?.position).toBe(18);
	expect(errors).toEqual([]);
});

test("default motion completes a full turn without errors", async ({ page }) => {
	// choreography (not reduced motion) must still settle cleanly
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	await page.goto("/?xspace-test");
	await page.getByTestId("seat-2").click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("roll-dice")).toBeVisible();
	await page.evaluate(() => window.__xspace?.seedDice([3, 4])); // 0 → 7 → warp 21
	await page.getByTestId("roll-dice").click();
	await expect
		.poll(async () => (await snapshot(page)).players[0]?.position, { timeout: 8000 })
		.toBe(21);
	await expect(page.getByTestId("end-turn")).toBeVisible();
	expect(errors).toEqual([]);
});
