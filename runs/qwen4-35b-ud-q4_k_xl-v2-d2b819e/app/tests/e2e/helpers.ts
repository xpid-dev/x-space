import { expect, type Page } from "@playwright/test";

/**
 * Typed view of the narrow test seam installed by `?xspace-test`
 * (see src/lib/stores/test-seam.ts). E2E uses it for deterministic dice and
 * ship placement — never for asserting gameplay itself.
 */
interface Seam {
	startGame(playerCount: number, seed?: number, modifiers?: Record<string, boolean>): void;
	setNextDice(a: number, b: number): void;
	/** Force the next card draw from a deck to a specific card id. */
	setNextCard(deck: "cosmic-anomaly" | "subspace-transmission", cardId: number): void;
	/** Set the round counter (stages a Turn-Limit finale). */
	setTurn(turn: number): void;
	placePlayer(playerIndex: number, space: number): void;
	setCredits(playerIndex: number, credits: number): void;
	setOwner(space: number, playerIndex: number | null): void;
	setBuildings(space: number, level: number): void;
	setMortgaged(space: number, mortgaged: boolean): void;
	/** How many canvas rAF loops are currently running (teardown assertions). */
	fxLoopCount(): number;
	snapshot(): unknown;
	reset(): void;
}

/** Collect uncaught page errors and console errors for zero-error assertions. */
export function trackErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

export async function openSetup(page: Page, withSeam = true): Promise<void> {
	await page.goto(withSeam ? "/?xspace-test=1" : "/");
	await expect(page.getByRole("heading", { name: /space monopoly/i })).toBeVisible();
}

/** Walk the real Setup screen: pick a crew size and launch. */
export async function launchFromSetup(page: Page, count: 2 | 3 | 4): Promise<void> {
	await page
		.getByRole("radio", { name: new RegExp(`${count}\\s*${count}\\s*players`, "i") })
		.click();
	await page.getByRole("button", { name: /launch mission/i }).click();
	await expect(page.locator("[data-board]")).toBeVisible();
}

export async function startGameSeam(
	page: Page,
	count: number,
	seed?: number,
	modifiers?: Record<string, boolean>,
): Promise<void> {
	await page.evaluate(
		([n, s, m]) => {
			const seam = (window as unknown as { __xspace?: Seam }).__xspace;
			seam!.startGame(n, s, m);
		},
		[count, seed, modifiers] as const,
	);
	await expect(page.locator("[data-board]")).toBeVisible();
}

/** Force the next card draw to a specific card (Milestone 3 seam). */
export async function forceCard(
	page: Page,
	deck: "cosmic-anomaly" | "subspace-transmission",
	cardId: number,
): Promise<void> {
	await page.evaluate(
		([d, c]) => {
			const seam = (window as unknown as { __xspace?: Seam }).__xspace;
			seam!.setNextCard(d, c);
		},
		[deck, cardId] as const,
	);
}

/** JSON-safe game snapshot through the seam (for ownership/modifier checks). */
export async function snapshotSeam(page: Page): Promise<Record<string, unknown> | null> {
	return page.evaluate(() => {
		const seam = (window as unknown as { __xspace?: Seam }).__xspace;
		return (seam!.snapshot() as Record<string, unknown> | null) ?? null;
	});
}

/** Stage the round counter (Turn-Limit finale). */
export async function setTurn(page: Page, turn: number): Promise<void> {
	await page.evaluate((t) => {
		const seam = (window as unknown as { __xspace?: Seam }).__xspace;
		seam!.setTurn(t);
	}, turn);
}

export async function placePlayer(page: Page, playerIndex: number, space: number): Promise<void> {
	await page.evaluate(
		([i, s]) => {
			const seam = (window as unknown as { __xspace?: Seam }).__xspace;
			seam!.placePlayer(i, s);
		},
		[playerIndex, space] as const,
	);
}

export async function setCredits(page: Page, playerIndex: number, credits: number): Promise<void> {
	await page.evaluate(
		([i, c]) => {
			const seam = (window as unknown as { __xspace?: Seam }).__xspace;
			seam!.setCredits(i, c);
		},
		[playerIndex, credits] as const,
	);
}

export async function setOwner(
	page: Page,
	space: number,
	playerIndex: number | null,
): Promise<void> {
	await page.evaluate(
		([s, i]) => {
			const seam = (window as unknown as { __xspace?: Seam }).__xspace;
			seam!.setOwner(s, i);
		},
		[space, playerIndex] as const,
	);
}

export async function setBuildings(page: Page, space: number, level: number): Promise<void> {
	await page.evaluate(
		([s, l]) => {
			const seam = (window as unknown as { __xspace?: Seam }).__xspace;
			seam!.setBuildings(s, l);
		},
		[space, level] as const,
	);
}

export async function setMortgaged(page: Page, space: number, mortgaged: boolean): Promise<void> {
	await page.evaluate(
		([s, m]) => {
			const seam = (window as unknown as { __xspace?: Seam }).__xspace;
			seam!.setMortgaged(s, m);
		},
		[space, mortgaged] as const,
	);
}

export async function roll(page: Page, a: number, b: number): Promise<void> {
	await page.evaluate(
		([da, db]) => {
			const seam = (window as unknown as { __xspace?: Seam }).__xspace;
			seam!.setNextDice(da, db);
		},
		[a, b] as const,
	);
	await page.locator('[data-action="roll"]').click();
}

export async function endTurn(page: Page): Promise<void> {
	await page.locator('[data-action="end-turn"]').click();
}

/**
 * Player 1 (Vega) takes a harmless +2 turn. After the flight settles we
 * answer whatever prompt appears — Milestone 3 added card draws (resolve),
 * and a card-driven leg can still land on unowned territory (pass) — before
 * ending the turn. Play returns to player 0.
 */
export async function vegaTurn(page: Page): Promise<void> {
	await roll(page, 1, 1);
	// Flight settled → any decision prompt is already mounted (or never comes).
	await expect(page.locator("[data-board]")).toHaveAttribute("data-animating", "false");
	const card = page.locator('[data-dialog="card"]');
	await card.waitFor({ state: "visible", timeout: 600 }).catch(() => {});
	if (await card.isVisible()) {
		await page.locator('[data-action="resolve-card"]').click();
		// A movement card flies the ship again — wait out that leg.
		await expect(page.locator("[data-board]")).toHaveAttribute("data-animating", "false");
	}
	const buy = page.locator('[data-dialog="buy"]');
	await buy.waitFor({ state: "visible", timeout: 600 }).catch(() => {});
	if (await buy.isVisible()) {
		await page.locator('[data-action="pass"]').click();
	}
	await endTurn(page);
}

export async function expectShipAt(page: Page, space: number, playerId: number): Promise<void> {
	await expect(page.locator(`[data-space="${space}"] [data-player="${playerId}"]`)).toBeVisible();
}

export async function expectNoShipAt(page: Page, space: number, playerId: number): Promise<void> {
	await expect(page.locator(`[data-space="${space}"] [data-player="${playerId}"]`)).toHaveCount(0);
}

export async function expectCredits(page: Page, playerId: number, text: string): Promise<void> {
	await expect(page.locator(`[data-panel="${playerId}"] [data-credits]`)).toHaveText(text);
}

/** An action dialog is on screen (waits out any ship-flight animation). */
export async function expectDialog(page: Page, name: string): Promise<void> {
	await expect(page.locator(`[data-dialog="${name}"]`)).toBeVisible();
}

/** No action dialog with this name is mounted (waits out exit animations). */
export async function expectNoDialog(page: Page, name: string): Promise<void> {
	await expect(page.locator(`[data-dialog="${name}"]`)).toHaveCount(0);
}

/** The HUD banner names the ship currently taking the turn. */
export async function expectTurnOf(page: Page, playerName: string): Promise<void> {
	await expect(page.locator(".hud__who")).toContainText(playerName);
}

export async function expectTrappedBadge(
	page: Page,
	playerId: number,
	counter: "0/3" | "1/3" | "2/3" | null,
): Promise<void> {
	const panel = page.locator(`[data-panel="${playerId}"]`);
	if (counter) await expect(panel).toContainText(`Trapped ${counter}`);
	else await expect(panel).not.toContainText("Trapped");
}

// ---------------------------------------------------------------------------
// Milestone 5 — Graphics Mode helpers
// ---------------------------------------------------------------------------

/** The persisted Graphics Mode preference key (see graphics-prefs.ts). */
export const GRAPHICS_KEY = "xspace:graphics";

/** The Graphics toggle (Setup footer or board topbar — whichever is live). */
export function graphicsButton(page: Page) {
	return page.locator("[data-action='graphics']").first();
}

/**
 * Drive the toggle to `want` with a real click, so the preference is always
 * written to localStorage — even when the app already booted into that mode.
 */
export async function setGraphicsMode(page: Page, want: "classic" | "enhanced"): Promise<void> {
	const button = graphicsButton(page);
	const pressed = (await button.getAttribute("aria-pressed")) === "true";
	if ((want === "enhanced") === pressed) {
		// Already there — flip away and back so the write is guaranteed.
		await button.click();
		await expect(button).toHaveAttribute("aria-pressed", String(want !== "enhanced"));
	}
	await button.click();
	await expect(button).toHaveAttribute("aria-pressed", String(want === "enhanced"));
}

/** The global animated backdrop canvas is mounted (Enhanced) or gone (Classic). */
export async function expectGraphicsCanvas(page: Page, present: boolean): Promise<void> {
	const canvas = page.locator("[data-graphics-canvas]");
	if (present) await expect(canvas).toBeVisible();
	else await expect(canvas).toHaveCount(0);
}

/** Live rAF-loop count through the test seam (zero-runaway-loop assertions). */
export async function fxLoopCount(page: Page): Promise<number> {
	return page.evaluate(() => {
		const seam = (window as unknown as { __xspace?: Seam }).__xspace;
		return seam!.fxLoopCount();
	});
}
