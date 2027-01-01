import { expect, type Page, test } from "@playwright/test";

function watchErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launch(page: Page, dice: string, players = 2) {
	const errors = watchErrors(page);
	await page.goto(`/?dice=${encodeURIComponent(dice)}`);
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await page.getByTestId(`seat-count-${players}`).click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("tile-0").locator('[data-testid="ship-0"]')).toHaveAttribute(
		"data-position",
		"0",
	);
	return errors;
}

async function rollAndSettle(page: Page) {
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("end-turn")).toBeEnabled();
}

async function endTurn(page: Page) {
	await page.getByTestId("end-turn").click();
	await expect(page.getByTestId("roll-dice")).toBeEnabled();
}

test.describe("movement (reduced motion, settled assertions)", () => {
	test.beforeEach(async ({ page }) => {
		await page.emulateMedia({ reducedMotion: "reduce" });
	});

	test("rolls and moves, then hands over the turn", async ({ page }) => {
		const errors = await launch(page, "3,2;1,1");
		await rollAndSettle(page);
		await expect(page.getByTestId("ship-0")).toHaveAttribute("data-position", "5");
		await endTurn(page);
		await rollAndSettle(page);
		await expect(page.getByTestId("ship-1")).toHaveAttribute("data-position", "2");
		expect(errors).toEqual([]);
	});

	test("wraps 26 → 2 and pays the Earth grant", async ({ page }) => {
		const errors = await launch(page, "6,6;1,1;6,6;1,1;1,1;1,1;2,2");
		await rollAndSettle(page); // p0: 12
		await endTurn(page);
		await rollAndSettle(page); // p1: 2
		await endTurn(page);
		await rollAndSettle(page); // p0: 24
		await endTurn(page);
		await rollAndSettle(page); // p1: 3
		await endTurn(page);
		await rollAndSettle(page); // p0: 26
		await endTurn(page);
		await rollAndSettle(page); // p1: 4
		await endTurn(page);
		await rollAndSettle(page); // p0: 26+4 wraps to 2
		await expect(page.getByTestId("ship-0")).toHaveAttribute("data-position", "2");
		expect(errors).toEqual([]);
	});

	test("wormhole Alpha warps 7 → 21", async ({ page }) => {
		const errors = await launch(page, "3,4");
		await rollAndSettle(page);
		await expect(page.getByTestId("ship-0")).toHaveAttribute("data-position", "21");
		expect(errors).toEqual([]);
	});

	test("wormhole Beta warps 21 → 7 with Earth grant", async ({ page }) => {
		const errors = await launch(page, "6,6;1,1;3,6");
		await rollAndSettle(page); // p0: 12
		await endTurn(page);
		await rollAndSettle(page); // p1: 2
		await endTurn(page);
		await rollAndSettle(page); // p0: 12+9=21 → warp to 7
		await expect(page.getByTestId("ship-0")).toHaveAttribute("data-position", "7");
		await expect(page.getByTestId("command-deck")).toContainText("1,700 CR");
		expect(errors).toEqual([]);
	});

	test("Black Hole traps, then doubles escape moves", async ({ page }) => {
		const errors = await launch(page, "3,3;1,1;4,4;1,1;2,2");
		await rollAndSettle(page); // p0: 6
		await endTurn(page);
		await rollAndSettle(page); // p1: 2
		await endTurn(page);
		await rollAndSettle(page); // p0: 14 trapped
		await expect(page.getByTestId("ship-0")).toHaveAttribute("data-position", "14");
		await expect(page.getByTestId("command-deck")).toContainText("BLACK HOLE");
		await endTurn(page);
		await rollAndSettle(page); // p1: 3
		await endTurn(page);
		await rollAndSettle(page); // p0 doubles → 18
		await expect(page.getByTestId("ship-0")).toHaveAttribute("data-position", "18");
		expect(errors).toEqual([]);
	});

	test("Black Hole paid escape frees in place, then roll moves", async ({ page }) => {
		const errors = await launch(page, "3,3;1,1;4,4;1,1;1,2");
		await rollAndSettle(page); // p0: 6
		await endTurn(page);
		await rollAndSettle(page); // p1: 2
		await endTurn(page);
		await rollAndSettle(page); // p0: 14 trapped
		await endTurn(page);
		await rollAndSettle(page); // p1: 3
		await endTurn(page);
		await page.getByTestId("pay-escape").click();
		await expect(page.getByTestId("command-deck")).not.toContainText("BLACK HOLE");
		await rollAndSettle(page); // p0: 14+3=17
		await expect(page.getByTestId("ship-0")).toHaveAttribute("data-position", "17");
		expect(errors).toEqual([]);
	});
});

test("normal motion shows the 3D dice tumble before settling", async ({ page }) => {
	const errors = watchErrors(page);
	await page.goto("/?dice=1,2");
	await page.getByTestId("launch-mission").click();
	await page.getByTestId("roll-dice").click();
	await expect(page.locator(".dice-tumbling").first()).toBeVisible();
	await expect(page.getByTestId("ship-0")).toHaveAttribute("data-position", "3", { timeout: 5000 });
	expect(errors).toEqual([]);
});

test("dice hold the rolled faces after the tumble, before flight finishes", async ({ page }) => {
	const errors = watchErrors(page);
	await page.goto("/?dice=1,2");
	await page.getByTestId("launch-mission").click();
	await page.getByTestId("roll-dice").click();
	// After the 650ms tumble the fill-forwards hold must show face 1 (identity)
	// and face 2 (rotateX(-90deg)), not snap to a default face.
	await expect
		.poll(
			() =>
				page.evaluate(
					() =>
						getComputedStyle(
							document.querySelector('[data-testid="dice-1"] .dice-cube') ?? document.body,
						).transform,
				),
			{ timeout: 2000 },
		)
		.toBe("matrix(1, 0, 0, 1, 0, 0)");
	await expect
		.poll(
			() =>
				page.evaluate(
					() =>
						getComputedStyle(
							document.querySelector('[data-testid="dice-2"] .dice-cube') ?? document.body,
						).transform,
				),
			{ timeout: 2000 },
		)
		.toBe("matrix3d(1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1)");
	await expect(page.getByTestId("ship-0")).toHaveAttribute("data-position", "3", { timeout: 5000 });
	expect(errors).toEqual([]);
});

async function holdTransform(page: Page, testId: string): Promise<string> {
	return page.evaluate(
		(id) =>
			getComputedStyle(document.querySelector(`[data-testid="${id}"] .dice-cube`) ?? document.body)
				.transform,
		testId,
	);
}

test("dice hold faces 3, 4 and 6 (not flipped to 4, 3 and 1) during the settle hold", async ({
	page,
}) => {
	const errors = watchErrors(page);
	await page.goto("/?dice=3,4;6,1");
	await page.getByTestId("launch-mission").click();
	// Face 3 is rotateY(-90deg), face 4 is rotateY(90deg): a 180deg-flipped
	// 100% keyframe shows 4 and 3 respectively (REV-1/QA-1).
	await page.getByTestId("roll-dice").click();
	await expect
		.poll(() => holdTransform(page, "dice-1"), { timeout: 2000 })
		.toBe("matrix3d(0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 0, 1)");
	await expect
		.poll(() => holdTransform(page, "dice-2"), { timeout: 2000 })
		.toBe("matrix3d(0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1)");
	await expect(page.getByTestId("ship-0")).toHaveAttribute("data-position", "21", {
		timeout: 5000,
	});
	await page.getByTestId("end-turn").click();
	// Face 6 is rotateY(180deg); a 180deg-flipped keyframe shows face 1.
	await page.getByTestId("roll-dice").click();
	await expect
		.poll(() => holdTransform(page, "dice-1"), { timeout: 2000 })
		.toBe("matrix3d(-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1)");
	await expect
		.poll(() => holdTransform(page, "dice-2"), { timeout: 2000 })
		.toBe("matrix(1, 0, 0, 1, 0, 0)");
	await expect(page.getByTestId("ship-1")).toHaveAttribute("data-position", "7", {
		timeout: 5000,
	});
	expect(errors).toEqual([]);
});

test("wormhole warp renders portal and shockwave set-pieces", async ({ page }) => {
	const errors = watchErrors(page);
	await page.goto("/?dice=3,4");
	await page.getByTestId("launch-mission").click();
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("tile-7").locator(".tile-portal")).toBeVisible({ timeout: 3000 });
	await expect(page.getByTestId("tile-21").locator(".tile-shockwave")).toBeVisible();
	await expect(page.getByTestId("ship-0")).toHaveAttribute("data-position", "21", {
		timeout: 5000,
	});
	expect(errors).toEqual([]);
});

test("Black Hole capture renders the accretion set-piece", async ({ page }) => {
	const errors = watchErrors(page);
	await page.goto("/?dice=3,3;1,1;4,4");
	await page.getByTestId("launch-mission").click();
	const rollAndEnd = async () => {
		await page.getByTestId("roll-dice").click();
		await expect(page.getByTestId("end-turn")).toBeEnabled({ timeout: 5000 });
		await page.getByTestId("end-turn").click();
		await expect(page.getByTestId("roll-dice")).toBeEnabled({ timeout: 5000 });
	};
	await rollAndEnd(); // p0 -> 6
	await rollAndEnd(); // p1 -> 2
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("tile-14").locator(".tile-accretion")).toBeVisible({
		timeout: 3000,
	});
	await expect(page.getByTestId("ship-0")).toHaveAttribute("data-position", "14", {
		timeout: 5000,
	});
	expect(errors).toEqual([]);
});

test("Earth flyby renders ring pulse and +200 CR badge", async ({ page }) => {
	const errors = watchErrors(page);
	await page.goto("/?dice=6,6;1,1;6,6;1,1;1,1;1,1;2,2");
	await page.getByTestId("launch-mission").click();
	const rollAndEnd = async () => {
		await page.getByTestId("roll-dice").click();
		await expect(page.getByTestId("end-turn")).toBeEnabled({ timeout: 5000 });
		await page.getByTestId("end-turn").click();
		await expect(page.getByTestId("roll-dice")).toBeEnabled({ timeout: 5000 });
	};
	for (let i = 0; i < 6; i += 1) await rollAndEnd(); // p0 -> 26
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("tile-0").locator(".tile-earth-badge")).toBeVisible({
		timeout: 3000,
	});
	await expect(page.getByTestId("ship-0")).toHaveAttribute("data-position", "2", { timeout: 5000 });
	expect(errors).toEqual([]);
});

test.describe("mobile tile readouts (390x844)", () => {
	test.use({ viewport: { width: 390, height: 844 } });

	test("every tile name is legible (not squeezed/clipped) in the side columns", async ({
		page,
	}) => {
		const errors = watchErrors(page);
		await page.goto("/");
		await page.getByTestId("launch-mission").click();
		await expect(page.getByTestId("board")).toBeVisible();
		// QA-2: side-column names rendered at ~3px height with scrollHeight > clientHeight.
		const clipped = await page.evaluate(() =>
			[...document.querySelectorAll(".tile-name")]
				.filter((el) => el.scrollHeight > el.clientHeight + 1 || el.clientHeight < 16)
				.map((el) => el.textContent),
		);
		expect(clipped).toEqual([]);
		await expect(page.getByTestId("tile-7").locator(".tile-name")).toHaveText("Wormhole Alpha");
		await expect(page.getByTestId("tile-25").locator(".tile-name")).toHaveText(
			"Subspace Transmission",
		);
		await expect(page.getByTestId("tile-26").locator(".tile-name")).toHaveText("Orbital Gateway");
		expect(errors).toEqual([]);
	});

	test("every tile shows a price or readout, not just index and name", async ({ page }) => {
		const errors = watchErrors(page);
		await page.goto("/");
		await page.getByTestId("launch-mission").click();
		await expect(page.getByTestId("board")).toBeVisible();
		await expect(page.getByTestId("tile-1").locator(".tile-readout")).toContainText("CR");
		await expect(page.getByTestId("tile-0").locator(".tile-readout")).toHaveText("+200 CR");
		for (let i = 0; i < 28; i += 1) {
			await expect(page.getByTestId(`tile-${i}`).locator(".tile-readout")).toBeVisible();
		}
		expect(errors).toEqual([]);
	});
});
