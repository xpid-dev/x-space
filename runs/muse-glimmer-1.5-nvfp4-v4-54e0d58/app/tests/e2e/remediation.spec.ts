import { expect, type Page, test } from "@playwright/test";

function watchErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function startWithPlayers(page: Page, count: number, dice: string) {
	await page.goto(`/?dice=${dice}`);
	await page
		.locator('div[role="group"] button')
		.nth(count - 2)
		.click();
	await page.getByTestId("start-match").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("tile-0")).toBeVisible();
}

/** Polls until every listed token's settled box lies inside the given tile. */
async function expectTokensInside(page: Page, tile: number, ids: number[]) {
	await expect
		.poll(async () =>
			page.evaluate(
				({ tile, ids }) => {
					const tileEl = document.querySelector(`[data-testid="tile-${tile}"]`);
					if (!tileEl) return false;
					const tileBox = tileEl.getBoundingClientRect();
					return ids.every((id) => {
						const tokenEl = document.querySelector(`[data-testid="token-${id}"]`);
						if (!tokenEl) return false;
						const r = tokenEl.getBoundingClientRect();
						return (
							r.left >= tileBox.left - 1 &&
							r.top >= tileBox.top - 1 &&
							r.right <= tileBox.right + 1 &&
							r.bottom <= tileBox.bottom + 1
						);
					});
				},
				{ tile, ids },
			),
		)
		.toBe(true);
}

test("QA-1: all four ships sit inside Earth at game start", async ({ page }) => {
	const errors = watchErrors(page);
	await startWithPlayers(page, 4, "1,1");
	await expectTokensInside(page, 0, [0, 1, 2, 3]);
	expect(errors).toEqual([]);
});

test("QA-1: lower 2x2 slots stay inside the tile after a move settles", async ({ page }) => {
	const errors = watchErrors(page);
	// P0 rolls 1+1 to Venus (space 2); players 1-3 (slots 1,2,3) remain on Earth.
	await startWithPlayers(page, 4, "1,1");
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("token-0")).toHaveAttribute("data-position", "2");
	await expectTokensInside(page, 0, [1, 2, 3]);
	await expectTokensInside(page, 2, [0]);
	expect(errors).toEqual([]);
});

test("QA-1: Earth tile opens its inspector despite starting tokens on it", async ({ page }) => {
	const errors = watchErrors(page);
	await startWithPlayers(page, 2, "1,1");
	// Tokens must never intercept taps: hit-testing at a token's centre
	// falls through to the tile, on the tile itself.
	const hitThrough = await page.evaluate(() => {
		const token = document.querySelector('[data-testid="token-1"]');
		if (!token) return false;
		const r = token.getBoundingClientRect();
		const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
		return (
			getComputedStyle(token).pointerEvents === "none" &&
			hit?.closest('[data-testid="tile-0"]') !== null
		);
	});
	expect(hitThrough).toBe(true);
	// Geometric clearance, not just hit-testing: the tile centre must sit
	// outside every token box with >=2px to spare (the 0.27/0.73 + 18px
	// layout cleared it by 0.22px on mobile and tripped the probe).
	const centreClear = await page.evaluate(() => {
		const tile = document.querySelector('[data-testid="tile-0"]')?.getBoundingClientRect();
		if (!tile) return false;
		const cx = tile.left + tile.width / 2;
		const cy = tile.top + tile.height / 2;
		return [0, 1].every((id) => {
			const r = document.querySelector(`[data-testid="token-${id}"]`)?.getBoundingClientRect();
			return !r || cx < r.left - 2 || cx > r.right + 2 || cy < r.top - 2 || cy > r.bottom + 2;
		});
	});
	expect(centreClear).toBe(true);
	await page.getByTestId("tile-0").click();
	await expect(page.getByTestId("inspector-0")).toBeVisible();
	await expect(page.getByTestId("inspector-0")).toContainText("Earth");
	expect(errors).toEqual([]);
});

test("QA-3: turn banner never overlaps a board tile", async ({ page }) => {
	const errors = watchErrors(page);
	await startWithPlayers(page, 2, "1,1");
	await expect(page.getByTestId("turn-banner")).toBeVisible();
	const overlaps = await page.evaluate(() => {
		const banner = document.querySelector('[data-testid="turn-banner"]')?.getBoundingClientRect();
		if (!banner) return true;
		return Array.from({ length: 28 }, (_, i) =>
			document.querySelector(`[data-testid="tile-${i}"]`)?.getBoundingClientRect(),
		).some((tile) => tile != null && banner.bottom > tile.top + 1 && banner.top < tile.bottom - 1);
	});
	expect(overlaps).toBe(false);
	expect(errors).toEqual([]);
});

test("REV-2: duplicate names (case/whitespace variants) block Launch Match", async ({ page }) => {
	const errors = watchErrors(page);
	await page.goto("/?dice=1,1");
	await page.getByTestId("player-name-0").fill("Ada");
	await page.getByTestId("player-name-1").fill("  ada ");
	await expect(page.getByTestId("start-match")).toBeDisabled();
	await expect(page.getByTestId("board")).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("QA-2: every tile name fits its tile without mid-word breaking", async ({ page }) => {
	const errors = watchErrors(page);
	await startWithPlayers(page, 2, "1,1");
	const fits = await page.evaluate(() =>
		Array.from({ length: 28 }, (_, i) => {
			const wrap = document.querySelector(`[data-testid="space-name-${i}"]`);
			if (!wrap) return false;
			const visible = Array.from(wrap.children).find(
				(el) => (el as HTMLElement).offsetParent !== null,
			);
			if (!visible) return false;
			const style = getComputedStyle(visible);
			return (
				visible.scrollWidth <= visible.clientWidth + 1 &&
				style.overflowWrap !== "break-word" &&
				style.wordBreak !== "break-word"
			);
		}),
	);
	expect(fits).toEqual(Array(28).fill(true));

	const visibleName = (i: number) =>
		page.evaluate((index) => {
			const wrap = document.querySelector(`[data-testid="space-name-${index}"]`);
			if (!wrap) return "";
			return (
				Array.from(wrap.children).find((el) => (el as HTMLElement).offsetParent !== null)
					?.textContent ?? ""
			);
		}, i);
	const viewport = await page.viewportSize();
	const narrow = viewport != null && viewport.width < 640;
	if (narrow) {
		// Concise label where the full name cannot fit; core names stay whole.
		expect(await visibleName(11)).toBe("Subspace");
		expect(await visibleName(7)).toBe("Wormhole Alpha");
		expect(await visibleName(21)).toBe("Wormhole Beta");
		expect(await visibleName(3)).toBe("Andromeda");
		expect(await visibleName(24)).toBe("Triangulum");
	} else {
		expect(await visibleName(11)).toBe("Subspace Transmission");
	}
	expect(errors).toEqual([]);
});

test("M7-QA-1: v3 save with pendingTrade missing index lists boots to Setup without error", async ({
	page,
}) => {
	const errors = watchErrors(page);
	await startWithPlayers(page, 2, "1,1");
	// Corrupt the persisted save exactly as reported: pendingTrade without
	// proposerIndices / recipientIndices.
	const hadSave = await page.evaluate(() => {
		const raw = localStorage.getItem("xspace.save.v3");
		if (!raw) return false;
		const envelope = JSON.parse(raw) as { state: Record<string, unknown> };
		envelope.state.pendingTrade = {
			proposerId: 0,
			recipientId: 1,
			proposerCredits: 10,
			recipientCredits: 0,
			proposerThrusters: 0,
			recipientThrusters: 0,
		};
		localStorage.setItem("xspace.save.v3", JSON.stringify(envelope));
		return true;
	});
	expect(hadSave).toBe(true);
	await page.reload();
	await expect(page.getByTestId("start-match")).toBeVisible();
	await expect(page.getByTestId("resume-prompt")).toHaveCount(0);
	await expect(page.getByTestId("board")).toHaveCount(0);
	expect(errors).toEqual([]);
});
