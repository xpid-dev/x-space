import { expect, type Page, test } from "@playwright/test";

function trackErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launch(page: Page, dice: number[]) {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto(`/?dice=${dice.join(",")}`);
	await expect(page.getByRole("heading", { name: "SPACE MONOPOLY" })).toBeVisible();
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("ship-0")).toHaveAttribute("data-space", "0");
}

async function takeTurn(page: Page, shipId: number, expectedSpace: string, endTurn = true) {
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId(`ship-${shipId}`)).toHaveAttribute("data-space", expectedSpace);
	if (endTurn) {
		await page.getByTestId("end-turn").click();
	}
}

test("setup is first screen and ships move & wrap with Earth grant", async ({ page }) => {
	const errors = trackErrors(page);
	await launch(page, [3, 3, 1, 1, 5, 5, 1, 1, 5, 5, 1, 1, 2, 2]);
	await takeTurn(page, 0, "6");
	await takeTurn(page, 1, "2");
	await takeTurn(page, 0, "16");
	await takeTurn(page, 1, "4");
	await takeTurn(page, 0, "26");
	await takeTurn(page, 1, "6");
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("ship-0")).toHaveAttribute("data-space", "2");
	await expect(page.getByText("1,700 CR").first()).toBeVisible();
	expect(errors).toEqual([]);
});

test("both wormholes warp, Beta granting +200", async ({ page }) => {
	const errors = trackErrors(page);
	await launch(page, [3, 2, 1, 1, 1, 1, 1, 1, 6, 6, 1, 1, 3, 1, 1, 1, 4, 4, 1, 1, 2, 2]);
	await takeTurn(page, 0, "5");
	await takeTurn(page, 1, "2");
	await takeTurn(page, 0, "21"); // Alpha warp
	await takeTurn(page, 1, "4");
	await takeTurn(page, 0, "5"); // 21 + 12 wraps to 5
	await takeTurn(page, 1, "6");
	await takeTurn(page, 0, "9");
	await takeTurn(page, 1, "8");
	await takeTurn(page, 0, "17");
	await takeTurn(page, 1, "10");
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("ship-0")).toHaveAttribute("data-space", "7"); // Beta warp
	// +200 for the 21->5 Earth pass plus +200 for the Beta warp.
	await expect(page.getByText("1,900 CR").first()).toBeVisible();
	expect(errors).toEqual([]);
});

test("Black Hole traps and doubles escape", async ({ page }) => {
	const errors = trackErrors(page);
	await launch(page, [6, 6, 1, 1, 1, 1, 1, 1, 2, 2]);
	await takeTurn(page, 0, "12");
	await takeTurn(page, 1, "2");
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("ship-0")).toHaveAttribute("data-space", "14");
	await expect(page.getByTestId("pay-escape")).toHaveCount(0);
	await page.getByTestId("end-turn").click();
	await takeTurn(page, 1, "4");
	await takeTurn(page, 0, "18", false);
	expect(errors).toEqual([]);
});

test("Black Hole paid escape is pre-roll", async ({ page }) => {
	const errors = trackErrors(page);
	// P1 traps at 14, P2 moves, P1 returns trapped and pays 50 CR before rolling.
	await launch(page, [6, 6, 1, 1, 1, 1, 1, 2, 1, 2]);
	await takeTurn(page, 0, "12");
	await takeTurn(page, 1, "2");
	await takeTurn(page, 0, "14");
	await takeTurn(page, 1, "5");
	await expect(page.getByTestId("pay-escape")).toBeVisible();
	await page.getByTestId("pay-escape").click();
	await expect(page.getByTestId("pay-escape")).toHaveCount(0);
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("ship-0")).toHaveAttribute("data-space", "17");
	expect(errors).toEqual([]);
});

test("tiles occupy 28 distinct perimeter cells with corners at 0 and 14", async ({ page }) => {
	const errors = trackErrors(page);
	await launch(page, [1, 1]);
	const rects = async () =>
		page.evaluate(() =>
			Array.from(document.querySelectorAll<HTMLElement>("[data-space-index]")).map((el) => {
				const r = el.getBoundingClientRect();
				return {
					index: Number(el.dataset.spaceIndex),
					x: r.x,
					y: r.y,
					width: r.width,
					height: r.height,
				};
			}),
		);
	await expect
		.poll(async () => {
			const rs = await rects();
			return new Set(rs.map((r) => `${Math.round(r.x)},${Math.round(r.y)}`)).size;
		})
		.toBe(28);
	const rs = await rects();
	expect(rs).toHaveLength(28);
	for (let i = 0; i < rs.length; i++) {
		for (let j = i + 1; j < rs.length; j++) {
			const a = rs[i] as (typeof rs)[number];
			const b = rs[j] as (typeof rs)[number];
			expect(
				a.x >= b.x + b.width - 1 ||
					b.x >= a.x + a.width - 1 ||
					a.y >= b.y + b.height - 1 ||
					b.y >= a.y + a.height - 1,
			).toBe(true);
		}
	}
	const earth = rs.find((r) => r.index === 0) as (typeof rs)[number];
	const blackHole = rs.find((r) => r.index === 14) as (typeof rs)[number];
	expect(earth.x + earth.width).toBeGreaterThanOrEqual(
		Math.max(...rs.map((r) => r.x + r.width)) - 1,
	);
	expect(earth.y + earth.height).toBeGreaterThanOrEqual(
		Math.max(...rs.map((r) => r.y + r.height)) - 1,
	);
	expect(blackHole.x).toBeLessThanOrEqual(Math.min(...rs.map((r) => r.x)) + 1);
	expect(blackHole.y).toBeLessThanOrEqual(Math.min(...rs.map((r) => r.y)) + 1);
	// Tile text must fully fit its cell: no horizontal or vertical overflow,
	// and no leaf text element collapsed to zero height (flex-shrink squeeze).
	await expect
		.poll(async () =>
			page.evaluate(() => {
				const clipped: string[] = [];
				for (const el of document.querySelectorAll<HTMLElement>("[data-space-index]")) {
					for (const d of el.querySelectorAll<HTMLElement>("*")) {
						const bad =
							d.scrollWidth > d.clientWidth + 1 ||
							d.scrollHeight > d.clientHeight + 1 ||
							(d.children.length === 0 &&
								d.textContent?.trim() &&
								d.getBoundingClientRect().height < 8);
						if (bad) clipped.push(`${el.dataset.spaceIndex}:${d.tagName}.${d.className}`);
					}
				}
				return clipped;
			}),
		)
		.toEqual([]);
	expect(errors).toEqual([]);
});

test("failed Black Hole escape keeps the ship at 14 during animation", async ({ page }) => {
	const errors = trackErrors(page);
	// Deliberately no reduced-motion emulation: the flight bug only showed
	// in the animated choreography, so sample data-space throughout it.
	await page.goto("/?dice=6,6,1,1,1,1,1,1,1,2");
	await expect(page.getByRole("heading", { name: "SPACE MONOPOLY" })).toBeVisible();
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.getByTestId("board")).toBeVisible();
	await takeTurn(page, 0, "12");
	await takeTurn(page, 1, "2");
	await takeTurn(page, 0, "14");
	await takeTurn(page, 1, "4");
	// Record every data-space value the ship takes during the roll, then
	// wait on the observable settled state (END TURN re-enabled).
	await page.evaluate(() => {
		const el = document.querySelector<HTMLElement>('[data-testid="ship-0"]');
		const seen = new Set<string>([el?.getAttribute("data-space") ?? "null"]);
		const observer = new MutationObserver(() => seen.add(el?.getAttribute("data-space") ?? "null"));
		if (el) observer.observe(el, { attributes: true, attributeFilter: ["data-space"] });
		(window as unknown as Record<string, unknown>).__seenSpaces = seen;
		(window as unknown as Record<string, unknown>).__shipObserver = observer;
	});
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("end-turn")).toBeEnabled();
	const seen = await page.evaluate(() => {
		const w = window as unknown as Record<string, unknown>;
		const el = document.querySelector<HTMLElement>('[data-testid="ship-0"]');
		(w.__shipObserver as MutationObserver | undefined)?.disconnect();
		const values = [...(w.__seenSpaces as Set<string>)];
		// Flush any queued observation before asserting.
		return [...new Set([...values, el?.getAttribute("data-space") ?? "null"])];
	});
	expect(seen).toEqual(["14"]);
	expect(errors).toEqual([]);
});

test("no horizontal overflow on setup or board", async ({ page }) => {
	const errors = trackErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/?dice=1,1");
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - window.innerWidth,
	);
	expect(overflow).toBeLessThanOrEqual(2);
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.getByTestId("board")).toBeVisible();
	const boardOverflow = await page.evaluate(
		() => document.documentElement.scrollWidth - window.innerWidth,
	);
	expect(boardOverflow).toBeLessThanOrEqual(2);
	expect(errors).toEqual([]);
});
