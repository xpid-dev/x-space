import { expect, type Page, test } from "@playwright/test";

function watchErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	return errors;
}

async function startGame(
	page: Page,
	rolls: number[],
	playerCount = 2,
	cardId?: string,
): Promise<string[]> {
	const errors = watchErrors(page);
	const params = new URLSearchParams({ rolls: rolls.join(",") });
	if (cardId) params.set("cards", cardId);
	await page.goto(`/?${params.toString()}`);
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	if (playerCount !== 2) await page.getByTestId(`player-count-${playerCount}`).click();
	await page.getByTestId("start-match").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("roll-dice")).toBeEnabled();
	return errors;
}

async function expectSettled(page: Page, player: number, space: number): Promise<void> {
	const token = page.locator(`.ship-token[data-player="${player}"]`);
	await expect(token).toHaveAttribute("data-space", String(space));
	await expect(token).toHaveAttribute("data-moving", "false");
}

async function settleAuctions(page: Page): Promise<void> {
	for (let index = 0; index < 8; index += 1) {
		if ((await page.getByTestId("game-hud").getAttribute("data-phase")) !== "auction") return;
		const drop = page.getByTestId("auction-drop");
		await expect(drop).toBeVisible();
		await drop.click();
	}
	throw new Error("Auction did not settle");
}

async function resolveActionDialog(page: Page): Promise<void> {
	if ((await page.getByTestId("game-hud").getAttribute("data-phase")) === "card") {
		const resolve = page.getByTestId("resolve-card");
		await expect(resolve).toBeVisible();
		await resolve.click();
	} else if (await page.getByTestId("pass-purchase").isVisible()) {
		await page.getByTestId("pass-purchase").click();
		await page.waitForFunction(() => {
			const phase = document.querySelector('[data-testid="game-hud"]')?.getAttribute("data-phase");
			return phase !== "purchase";
		});
		await settleAuctions(page);
	} else if (await page.getByTestId("skip-upgrade").isVisible()) {
		await page.getByTestId("skip-upgrade").click();
	}
}

async function takeTurn(
	page: Page,
	player: number,
	dice: [number, number],
	space: number,
	end = true,
): Promise<void> {
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-active-player", String(player));
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("dice")).toHaveAttribute("data-values", dice.join("-"));
	await expectSettled(page, player, space);
	await resolveActionDialog(page);
	if (end) await page.getByTestId("end-turn").click();
}

test("movement wraps from 26 to 2 and pays Earth", async ({ page }) => {
	const errors = await startGame(
		page,
		[6, 6, 1, 1, 6, 6, 1, 1, 1, 1, 1, 1, 2, 2],
		2,
		"solar-flare",
	);
	await takeTurn(page, 0, [6, 6], 12);
	await takeTurn(page, 1, [1, 1], 2);
	await takeTurn(page, 0, [6, 6], 24);
	await takeTurn(page, 1, [1, 1], 4);
	await takeTurn(page, 0, [1, 1], 26);
	await takeTurn(page, 1, [1, 1], 6);
	await takeTurn(page, 0, [2, 2], 2, false);
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-credits", "1700");
	expect(errors).toEqual([]);
});

test("Alpha warps once to Beta without chaining", async ({ page }) => {
	const errors = await startGame(page, [1, 1, 1, 1, 1, 2, 1, 1, 1, 1], 2, "solar-flare");
	await takeTurn(page, 0, [1, 1], 2);
	await takeTurn(page, 1, [1, 1], 2);
	await takeTurn(page, 0, [1, 2], 5);
	await takeTurn(page, 1, [1, 1], 4);
	await takeTurn(page, 0, [1, 1], 21, false);
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-position", "21");
	expect(errors).toEqual([]);
});

test("Beta warps once to Alpha and awards Earth", async ({ page }) => {
	const errors = await startGame(page, [6, 6, 1, 1, 3, 4, 1, 1, 1, 1], 2, "solar-flare");
	await takeTurn(page, 0, [6, 6], 12);
	await takeTurn(page, 1, [1, 1], 2);
	await takeTurn(page, 0, [3, 4], 19);
	await takeTurn(page, 1, [1, 1], 4);
	await takeTurn(page, 0, [1, 1], 7, false);
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-credits", "1700");
	expect(errors).toEqual([]);
});

test("Black Hole traps and doubles release the ship", async ({ page }) => {
	const errors = await startGame(
		page,
		[6, 6, 1, 1, 1, 1, 1, 1, 2, 2],
		2,
		"solar-flare,singularity",
	);
	await takeTurn(page, 0, [6, 6], 12);
	await takeTurn(page, 1, [1, 1], 2);
	await takeTurn(page, 0, [1, 1], 14, false);
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "awaiting-end");
	await page.getByTestId("end-turn").click();
	await takeTurn(page, 1, [1, 1], 4);
	await takeTurn(page, 0, [2, 2], 18, false);
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-position", "18");
	expect(errors).toEqual([]);
});

test("Black Hole non-double opens fuel payment and paid escape moves once", async ({ page }) => {
	const errors = await startGame(page, [6, 6, 1, 1, 1, 1, 1, 1, 1, 2], 2, "solar-flare");
	await takeTurn(page, 0, [6, 6], 12);
	await takeTurn(page, 1, [1, 1], 2);
	await takeTurn(page, 0, [1, 1], 14);
	await takeTurn(page, 1, [1, 1], 4);
	await takeTurn(page, 0, [1, 2], 14, false);
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "black-hole-payment");
	await page.getByTestId("pay-fuel").click();
	await expectSettled(page, 0, 17);
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-credits", "1450");
	expect(errors).toEqual([]);
});

test("normal movement animates and reduced motion is instant", async ({ page }) => {
	const errors = await startGame(page, [1, 1, 1, 1]);
	const firstToken = page.locator('.ship-token[data-player="0"]');
	await page.getByTestId("roll-dice").click();
	await expect(firstToken).toHaveAttribute("data-moving", "true");
	expect(await firstToken.evaluate((element) => element.getAnimations().length)).toBeGreaterThan(0);
	await expectSettled(page, 0, 2);
	await resolveActionDialog(page);
	await page.getByTestId("end-turn").click();

	await page.emulateMedia({ reducedMotion: "reduce" });
	const secondToken = page.locator('.ship-token[data-player="1"]');
	await page.getByTestId("roll-dice").click();
	expect(await secondToken.evaluate((element) => element.getAnimations().length)).toBe(0);
	await expect(secondToken).toHaveAttribute("data-moving", "false");
	await expectSettled(page, 1, 2);
	expect(await secondToken.evaluate((element) => element.getAnimations().length)).toBe(0);
	await expect(secondToken).toHaveCSS("transition-property", "none");
	await resolveActionDialog(page);
	const tokenBox = await secondToken.boundingBox();
	const targetBox = await page.locator('.tile-position[data-space="2"]').boundingBox();
	if (!tokenBox || !targetBox) throw new Error("Token or destination is not rendered");
	expect(tokenBox.x).toBeCloseTo(targetBox.x, 0);
	expect(tokenBox.y).toBeCloseTo(targetBox.y, 0);
	expect(errors).toEqual([]);
});

test("reduced motion change clears prior motion and settles computed coordinates", async ({
	page,
}) => {
	const errors = await startGame(page, [1, 1, 1, 1, 1, 1], 2, "solar-flare");
	const token = page.locator('.ship-token[data-player="0"]');
	await page.getByTestId("roll-dice").click();
	await expectSettled(page, 0, 2);
	await resolveActionDialog(page);
	await page.getByTestId("end-turn").click();
	await page.getByTestId("roll-dice").click();
	await expectSettled(page, 1, 2);
	await resolveActionDialog(page);
	await page.getByTestId("end-turn").click();

	await page.getByTestId("roll-dice").click();
	await expect(token).toHaveAttribute("data-moving", "true");
	await expect
		.poll(() => token.evaluate((element) => element.getAnimations()[0]?.playState))
		.toBe("running");
	const pausedState = await token.evaluate((element) => {
		const animation = element.getAnimations()[0];
		if (!animation) throw new Error("Active ship animation is missing");
		animation.pause();
		animation.addEventListener(
			"cancel",
			() => element.setAttribute("data-test-animation-cancelled", animation.playState),
			{ once: true },
		);
		return animation.playState;
	});
	expect(pausedState).toBe("paused");
	await page.emulateMedia({ reducedMotion: "reduce" });
	await expect(token).toHaveAttribute("data-test-animation-cancelled", "idle");
	await expectSettled(page, 0, 4);
	await expect(token).toHaveCSS("transition-property", "none");
	expect(await token.evaluate((element) => element.getAnimations().length)).toBe(0);
	const tokenBox = await token.boundingBox();
	const targetBox = await page.locator('.tile-position[data-space="4"]').boundingBox();
	if (!tokenBox || !targetBox) throw new Error("Token or destination is not rendered");
	expect(tokenBox.x).toBeCloseTo(targetBox.x, 0);
	expect(tokenBox.y).toBeCloseTo(targetBox.y, 0);
	await resolveActionDialog(page);
	expect(errors).toEqual([]);
});

test("setup and board crossfade in the same viewport", async ({ page }) => {
	const errors = watchErrors(page);
	await page.goto("/");
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await page.evaluate(() => {
		const observer = new MutationObserver(() => {
			const screens = Array.from(document.querySelectorAll<HTMLElement>(".screen-transition"));
			if (screens.length !== 2) return;
			const maxTop = Math.max(...screens.map((screen) => screen.getBoundingClientRect().top));
			document.documentElement.setAttribute("data-transition-overlap", "true");
			document.documentElement.setAttribute("data-transition-max-top", String(Math.round(maxTop)));
		});
		observer.observe(document.body, { childList: true, subtree: true });
	});
	await page.getByTestId("start-match").click();
	await expect(page.getByTestId("board")).toBeVisible();
	const root = page.locator("html");
	await expect(root).toHaveAttribute("data-transition-overlap", "true");
	await expect(root).toHaveAttribute("data-transition-max-top", "0");
	expect(errors).toEqual([]);
});

test("an exact dice queue reports exhaustion only when the next roll is due", async ({ page }) => {
	const errors = await startGame(page, [1, 1]);
	await page.getByTestId("roll-dice").click();
	await expectSettled(page, 0, 2);
	await expect(page.getByRole("alert")).toHaveCount(0);
	await resolveActionDialog(page);
	await page.getByTestId("end-turn").click();
	await expect(page.getByTestId("roll-dice")).toBeDisabled();
	await expect(page.getByRole("alert")).toContainText("No deterministic dice");
	expect(errors).toEqual([]);
});

test("a malformed dice queue fails closed without random fallback", async ({ page }) => {
	const errors = watchErrors(page);
	await page.goto("/?rolls=1,7");
	await page.getByTestId("start-match").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("roll-dice")).toBeDisabled();
	await expect(page.getByRole("alert")).toContainText("comma-separated pairs");
	expect(errors).toEqual([]);
});

test("the board has no horizontal overflow and touch-friendly primary controls", async ({
	page,
}) => {
	const errors = await startGame(page, [1, 1]);
	const metrics = await page.evaluate(() => ({
		scrollWidth: document.documentElement.scrollWidth,
		innerWidth: window.innerWidth,
	}));
	expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth);
	const rollBox = await page.getByTestId("roll-dice").boundingBox();
	const helpBox = await page.getByTestId("hud-help").boundingBox();
	const hudBox = await page.getByTestId("game-hud").boundingBox();
	if (!rollBox || !helpBox || !hudBox) throw new Error("Primary controls are not rendered");
	expect(helpBox.height).toBeGreaterThanOrEqual(44);
	for (const testId of [
		"graphics-toggle",
		"mute-toggle",
		"hud-help",
		"ai-speed",
		"board-new-game",
		"roll-dice",
		"open-trade",
	]) {
		const box = await page.getByTestId(testId).boundingBox();
		if (!box) throw new Error(`Missing touch control: ${testId}`);
		expect(box.width, `${testId} width`).toBeGreaterThanOrEqual(44);
		expect(box.height, `${testId} height`).toBeGreaterThanOrEqual(44);
	}
	expect(rollBox.width).toBeGreaterThanOrEqual(44);
	expect(rollBox.height).toBeGreaterThanOrEqual(44);
	expect(rollBox.y + rollBox.height).toBeLessThanOrEqual(hudBox.y + hudBox.height + 1);
	await expect(page.getByRole("img", { name: "Player 1 ship at space 0" })).toBeVisible();
	await expect(page.getByTestId("activity-log")).toHaveAttribute(
		"aria-label",
		"Mission activity log",
	);
	expect(errors).toEqual([]);
});

test("tile rule notes fit their tiles at tablet width", async ({ page }) => {
	await page.setViewportSize({ width: 768, height: 1024 });
	const errors = await startGame(page, []);
	await expect(page.getByTestId("board")).toHaveAttribute("data-layout", "perimeter");
	const clippedNotes = await page.locator(".space-note").evaluateAll((notes) =>
		notes
			.filter((note) => {
				const tile = note.closest(".tile-surface");
				if (!tile || getComputedStyle(note).display === "none") return false;
				const noteBox = note.getBoundingClientRect();
				const tileBox = tile.getBoundingClientRect();
				return (
					note.scrollWidth > note.clientWidth ||
					noteBox.left < tileBox.left - 1 ||
					noteBox.right > tileBox.right + 1 ||
					noteBox.top < tileBox.top - 1 ||
					noteBox.bottom > tileBox.bottom + 1
				);
			})
			.map((note) => note.textContent),
	);
	expect(clippedNotes).toEqual([]);
	expect(errors).toEqual([]);
});

test("mobile tile notes remain visible and contained", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	const errors = await startGame(page, []);
	const notes = await page.locator(".space-note").evaluateAll((elements) =>
		elements.map((note) => {
			const tile = note.closest(".tile-surface");
			if (!tile) throw new Error("Tile surface is missing");
			const noteBox = note.getBoundingClientRect();
			const tileBox = tile.getBoundingClientRect();
			return {
				text: note.textContent,
				display: getComputedStyle(note).display,
				clipped:
					noteBox.left < tileBox.left - 1 ||
					noteBox.right > tileBox.right + 1 ||
					noteBox.top < tileBox.top - 1 ||
					noteBox.bottom > tileBox.bottom + 1,
			};
		}),
	);
	expect(notes).toHaveLength(28);
	expect(notes.filter((note) => note.display === "none" || note.clipped)).toEqual([]);
	expect(errors).toEqual([]);
});

test("mobile tile contents and token docks remain contained", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	const errors = await startGame(page, [], 4);
	const geometry = await page.evaluate(() => {
		const surfaces = Array.from(document.querySelectorAll<HTMLElement>(".tile-surface")).map(
			(surface) => {
				const surfaceBox = surface.getBoundingClientRect();
				const dock = surface.querySelector<HTMLElement>(":scope > .token-dock");
				const dockBox = dock?.getBoundingClientRect();
				return {
					space: surface.closest<HTMLElement>(".board-tile")?.dataset.space,
					clipped:
						surface.scrollHeight > surface.clientHeight + 1 ||
						Boolean(
							dockBox &&
								(dockBox.top < surfaceBox.top - 1 || dockBox.bottom > surfaceBox.bottom + 1),
						),
				};
			},
		);
		const markers = Array.from(
			document.querySelectorAll<HTMLElement>(".ship-token .ship-marker"),
		).map((marker) => {
			const token = marker.closest<HTMLElement>(".ship-token");
			const surface = token
				? document.querySelector<HTMLElement>(
						`.board-tile[data-space="${token.dataset.space}"] .tile-surface`,
					)
				: null;
			if (!surface) throw new Error("Marker tile surface is missing");
			const markerBox = marker.getBoundingClientRect();
			const surfaceBox = surface.getBoundingClientRect();
			return {
				space: token?.dataset.space,
				clipped:
					markerBox.left < surfaceBox.left - 1 ||
					markerBox.right > surfaceBox.right + 1 ||
					markerBox.top < surfaceBox.top - 1 ||
					markerBox.bottom > surfaceBox.bottom + 1,
			};
		});
		return { surfaces, markers };
	});
	expect(geometry.surfaces).toHaveLength(28);
	expect(geometry.surfaces.filter((tile) => tile.clipped)).toEqual([]);
	expect(geometry.markers).toHaveLength(4);
	expect(geometry.markers.filter((marker) => marker.clipped)).toEqual([]);
	expect(errors).toEqual([]);
});

test("departing ships keep distinct slots during animation", async ({ page }) => {
	const errors = await startGame(page, [1, 1], 4);
	await page.getByTestId("roll-dice").click();
	const token = page.locator('.ship-token[data-player="0"]');
	await expect(token).toHaveAttribute("data-moving", "true");
	const boxes = await page.locator(".ship-token .ship-marker").evaluateAll((markers) =>
		markers.map((marker) => {
			const rect = marker.getBoundingClientRect();
			return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
		}),
	);
	for (let first = 0; first < boxes.length; first += 1) {
		for (let second = first + 1; second < boxes.length; second += 1) {
			const a = boxes[first];
			const b = boxes[second];
			expect(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top).toBe(
				true,
			);
		}
	}
	expect(errors).toEqual([]);
});

test("mobile ship markers do not cover wrapped tile labels", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	const errors = await startGame(page, [5, 6], 2, "system-uplink");
	await page.getByTestId("roll-dice").click();
	await expectSettled(page, 0, 11);
	await resolveActionDialog(page);
	const geometry = await page.evaluate(() => {
		const tile = document.querySelector<HTMLElement>('.board-tile[data-space="11"]');
		const label = tile?.querySelector<HTMLElement>(".space-name");
		const surface = tile?.querySelector<HTMLElement>(".tile-surface");
		if (!tile || !label || !surface) throw new Error("Space 11 label is missing");
		const range = document.createRange();
		range.selectNodeContents(label);
		const lines = Array.from(range.getClientRects()).map((rect) => ({
			left: rect.left,
			right: rect.right,
			top: rect.top,
			bottom: rect.bottom,
		}));
		const markers = Array.from(
			document.querySelectorAll<HTMLElement>(".ship-token .ship-marker"),
		).map((marker) => {
			const rect = marker.getBoundingClientRect();
			return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
		});
		const surfaceRect = surface.getBoundingClientRect();
		const overlaps = lines.flatMap((line) =>
			markers
				.filter(
					(marker) =>
						Math.min(line.right, marker.right) - Math.max(line.left, marker.left) > 0 &&
						Math.min(line.bottom, marker.bottom) - Math.max(line.top, marker.top) > 0,
				)
				.map((marker) => ({ line, marker })),
		);
		return {
			name: label.textContent,
			lineCount: lines.length,
			overlaps,
			clipped: lines.some(
				(line) =>
					line.left < surfaceRect.left - 1 ||
					line.right > surfaceRect.right + 1 ||
					line.top < surfaceRect.top - 1 ||
					line.bottom > surfaceRect.bottom + 1,
			),
		};
	});
	expect(geometry.name).toBe("Subspace Transmission");
	expect(geometry.lineCount).toBeGreaterThan(1);
	expect(geometry.clipped).toBe(false);
	expect(geometry.overlaps).toEqual([]);
	expect(errors).toEqual([]);
});

test("four ships occupy distinct 2x2 slots at Earth", async ({ page }) => {
	const errors = await startGame(page, [], 4);
	await expect(page.locator(".ship-token")).toHaveCount(4);
	for (let player = 0; player < 4; player += 1) {
		await expectSettled(page, player, 0);
	}
	await expect(page.locator('.board-tile[data-space="0"]')).toHaveAttribute("data-occupants", "4");
	const boxes = await page.locator(".ship-token .ship-marker").evaluateAll((markers) =>
		markers.map((marker) => {
			const rect = marker.getBoundingClientRect();
			return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
		}),
	);
	for (let first = 0; first < boxes.length; first += 1) {
		for (let second = first + 1; second < boxes.length; second += 1) {
			const a = boxes[first];
			const b = boxes[second];
			expect(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top).toBe(
				true,
			);
		}
	}
	expect(errors).toEqual([]);
});
