import { expect, type Page, test } from "@playwright/test";
import { createGame } from "../../src/lib/engine/game";
import { createSeededRng } from "../../src/lib/engine/rng";
import { LEGACY_V1_SAVE } from "../fixtures/legacyV1Save";
import { LEGACY_V2_SAVE } from "../fixtures/legacyV2Save";
import { queueDice, startGame } from "./helpers";

const errorsByPage = new WeakMap<Page, string[]>();
const LEGACY_V1_RAW = JSON.stringify(LEGACY_V1_SAVE);
const LEGACY_V2_RAW = JSON.stringify(LEGACY_V2_SAVE);

test.beforeEach(async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	errorsByPage.set(page, errors);
});

test.afterEach(async ({ page }) => {
	expect(errorsByPage.get(page) ?? []).toEqual([]);
});

interface AiStateSnapshot {
	activeController: "human" | "ai" | null;
	activeProfile: "conservative" | "aggressive" | null;
	locked: boolean;
	busy: boolean;
	pending: boolean;
	pendingPhase: string | null;
	storedSpeed: "normal" | "fast";
	effectiveSpeed: "normal" | "fast" | "instant";
}

async function aiState(page: Page): Promise<AiStateSnapshot> {
	return page.evaluate(() => {
		const hook = (
			window as Window & {
				__xSpaceTest?: { getAiState(): AiStateSnapshot };
			}
		).__xSpaceTest;
		if (!hook) throw new Error("Test hook window.__xSpaceTest is not installed");
		return hook.getAiState();
	});
}

async function configureSeat(
	page: Page,
	seat: number,
	controller: "human" | "ai",
	profile?: "conservative" | "aggressive",
): Promise<void> {
	const picker = page.locator(`[data-testid="seat-controller-${seat}"]`);
	if (controller === "ai") {
		await page.locator(`[data-testid="seat-controller-ai-${seat}"]`).click();
		await expect(picker).toHaveAttribute("data-controller", "ai");
		if (profile) {
			await page.locator(`[data-testid="ai-profile-${profile}-${seat}"]`).click();
			await expect(picker).toHaveAttribute("data-ai-profile", profile);
		}
	} else {
		await page.locator(`[data-testid="seat-controller-human-${seat}"]`).click();
		await expect(picker).toHaveAttribute("data-controller", "human");
		await expect(picker).toHaveAttribute("data-ai-profile", "");
	}
}

async function expectNoHorizontalOverflow(page: Page): Promise<void> {
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - window.innerWidth,
	);
	expect(overflow).toBeLessThanOrEqual(1);
}

test("setup configures mixed Human/AI seats and an AI Pilot takes a real turn", async ({
	page,
}) => {
	await page.goto("/");
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();
	await configureSeat(page, 0, "ai", "aggressive");
	await expect(page.locator('[data-testid="ai-profile-description-0"]')).toContainText(
		"Spends early and often",
	);
	await expect(page.locator(".roster-preview-item").first()).toHaveAttribute(
		"data-controller",
		"ai",
	);
	await expectNoHorizontalOverflow(page);

	await page.locator('[data-testid="start-game"]').click();
	await expect(page.locator('[data-screen="board"]')).toBeVisible();
	await expect(page.locator(".token-layer")).toHaveAttribute("data-ready", "true");
	await queueDice(page, [
		[1, 2],
		[1, 1],
	]);

	const hud = page.locator('[data-testid="hud"]');
	await expect(hud).toHaveAttribute("data-active-controller", "ai");
	await expect(hud).toHaveAttribute("data-ai-profile", "aggressive");
	await expect(page.locator('[data-testid="ai-pilot-badge"]')).toContainText("Aggressive");
	await expect(page.locator('[data-testid="roll-button"]')).toBeDisabled();
	await expect(page.locator('[data-testid="end-turn-button"]')).toBeDisabled();

	await expect(page.locator("[data-board]")).toHaveAttribute("data-active-player", "1", {
		timeout: 10_000,
	});
	await expect(hud).toHaveAttribute("data-active-controller", "human");
	await expect(page.locator('[data-testid="ai-pilot-badge"]')).toHaveCount(0);
	await expect(page.locator('[data-testid="roll-button"]')).toBeEnabled();
	await expect(page.locator('[data-owner="0"]')).toHaveCount(1);
	await expect(page.locator(".log-line").first()).toBeVisible();
	await expectNoHorizontalOverflow(page);

	const saved = await page.evaluate(() => {
		const raw = localStorage.getItem("x-space:save");
		return raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
	});
	const savedState = saved?.state as {
		players: { controller: string; aiProfile: string | null }[];
	};
	expect(saved?.schemaVersion).toBe(3);
	expect(savedState.players[0]?.controller).toBe("ai");
	expect(savedState.players[0]?.aiProfile).toBe("aggressive");
	expect(savedState.players[1]?.controller).toBe("human");
});

test("AI action dialogs stay readable but locked while header controls remain usable", async ({
	page,
}) => {
	await page.goto("/");
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();
	const base = createGame(2, {
		players: [
			{
				name: "Pilot 1",
				color: "sky",
				icon: "rocket",
				controller: "ai",
				aiProfile: "aggressive",
			},
			{
				name: "Human",
				color: "rose",
				icon: "star",
				controller: "human",
				aiProfile: null,
			},
		],
		rng: createSeededRng(3),
	});
	const buyState = {
		...base,
		phase: "buy-decision" as const,
		pendingPrompt: { spaceIndex: 1, playerId: 0 },
	};
	await page.evaluate(async (next) => {
		const hook = (
			window as Window & {
				__xSpaceTest?: {
					loadState(state: typeof buyState): void;
					cancelAi(): void;
				};
			}
		).__xSpaceTest;
		if (!hook) throw new Error("Test hook window.__xSpaceTest is not installed");
		hook.loadState(next);
		await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
		hook.cancelAi();
	}, buyState);
	await expect(page.locator('[data-screen="board"]')).toBeVisible();
	await expect(page.locator(".token-layer")).toHaveAttribute("data-ready", "true");

	const buy = page.locator('[data-testid="buy-dialog"]');
	await expect(buy).toBeVisible();
	await expect(buy).toHaveAttribute("data-ai-locked", "true");
	await expect(page.locator('[data-testid="buy-pass"]')).toBeDisabled();
	await expect(page.locator('[data-testid="buy-buy"]')).toBeDisabled();
	await page.evaluate(() => {
		document
			.querySelector<HTMLButtonElement>('[data-testid="buy-buy"]')
			?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
	});
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "buy-decision");

	// Header controls sit above the AI-locked action scrim and can stop the match.
	await expect(page.locator('[data-testid="new-game-button"]')).toBeVisible();
	await page.locator('[data-testid="new-game-button"]').click();
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();
	await expect.poll(async () => (await aiState(page)).busy).toBe(false);
});

test("All-AI spectator match auto-advances and New Game cancels pending timers", async ({
	page,
}) => {
	await page.goto("/");
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();
	await configureSeat(page, 0, "ai", "conservative");
	await configureSeat(page, 1, "ai", "aggressive");
	await page.locator('[data-testid="start-game"]').click();
	await expect(page.locator('[data-screen="board"]')).toBeVisible();
	await expect(page.locator(".token-layer")).toHaveAttribute("data-ready", "true");
	await queueDice(page, [
		[1, 2],
		[1, 1],
	]);

	const board = page.locator("[data-board]");
	const toggle = page.locator('[data-testid="ai-speed-toggle"]');
	await expect(board).toHaveAttribute("data-active-controller", "ai");
	await expect(page.locator('[data-testid="ai-pilot-badge"]')).toHaveAttribute(
		"data-ai-profile",
		"conservative",
	);
	await expect(toggle).toHaveAttribute("data-ai-speed", "normal");
	await toggle.click();
	await expect(toggle).toHaveAttribute("data-ai-speed", "fast");
	await expect(toggle).toHaveAttribute("data-effective-ai-speed", "fast");
	expect(await page.evaluate(() => localStorage.getItem("x-space:ai-speed"))).toBe("fast");

	await expect(board).toHaveAttribute("data-active-player", "1", { timeout: 10_000 });
	await expect(page.locator('[data-testid="ai-pilot-badge"]')).toHaveAttribute(
		"data-ai-profile",
		"aggressive",
	);
	await expect(page.locator('[data-roster-player="0"]')).toHaveAttribute("data-controller", "ai");
	await expect(page.locator('[data-roster-player="1"]')).toHaveAttribute("data-controller", "ai");
	await expect(page.locator(".log-line").first()).toBeVisible();

	await page.locator('[data-testid="new-game-button"]').click();
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();
	await expect.poll(async () => (await aiState(page)).busy).toBe(false);
	await expect.poll(async () => (await aiState(page)).pending).toBe(false);
	expect(await page.evaluate(() => localStorage.getItem("x-space:save"))).toBeNull();
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();
	await expect(page.locator('[data-testid="start-game"]')).toBeVisible();
});

test("AI speed persists, reduced motion overrides to Instant, and AI steps instantly", async ({
	page,
}) => {
	await page.goto("/");
	await startGame(page, 2);
	const toggle = page.locator('[data-testid="ai-speed-toggle"]');
	await expect(toggle).toHaveAttribute("data-ai-speed", "normal");
	await expect(toggle).toHaveAttribute("data-effective-ai-speed", "normal");
	await toggle.click();
	await expect(toggle).toHaveAttribute("data-ai-speed", "fast");
	await expect(toggle).toHaveAttribute("data-effective-ai-speed", "fast");
	expect(await page.evaluate(() => localStorage.getItem("x-space:ai-speed"))).toBe("fast");

	await page.reload();
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();
	await expect(page.locator('[data-testid="resume-prompt"]')).toBeVisible();
	await page.locator('[data-testid="resume-game"]').click();
	await expect(page.locator('[data-screen="board"]')).toBeVisible();
	await expect(page.locator('[data-testid="ai-speed-toggle"]')).toHaveAttribute(
		"data-ai-speed",
		"fast",
	);

	await page.emulateMedia({ reducedMotion: "reduce" });
	await expect(toggle).toHaveAttribute("data-reduced-motion", "true");
	await expect(toggle).toHaveAttribute("data-effective-ai-speed", "instant");
	await expect(toggle).toContainText("Instant");
	expect(await page.evaluate(() => localStorage.getItem("x-space:ai-speed"))).toBe("fast");
	expect((await aiState(page)).storedSpeed).toBe("fast");
	expect((await aiState(page)).effectiveSpeed).toBe("instant");

	await page.locator('[data-testid="new-game-button"]').click();
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();
	await configureSeat(page, 0, "ai", "conservative");
	await configureSeat(page, 1, "ai", "aggressive");
	await page.locator('[data-testid="start-game"]').click();
	await expect(page.locator('[data-screen="board"]')).toBeVisible();
	await expect(page.locator("[data-board]")).toHaveAttribute("data-active-player", "1", {
		timeout: 2500,
	});
	await page.locator('[data-testid="new-game-button"]').click();
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();
	await expect.poll(async () => (await aiState(page)).busy).toBe(false);
});

test("legacy v1 save fixture migrates losslessly on reload and resaves as v3", async ({ page }) => {
	await page.goto("/");
	await page.evaluate((raw) => localStorage.setItem("x-space:save", raw), LEGACY_V1_RAW);
	await page.reload();
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();
	const prompt = page.locator('[data-testid="resume-prompt"]');
	await expect(prompt).toBeVisible();
	await expect(page.locator('[data-testid="resume-summary"]')).toHaveAttribute("data-round", "4");
	await expect(page.locator('[data-testid="resume-summary"]')).toHaveAttribute("data-players", "2");
	await expect(prompt).toContainText("Player 1");
	expect(await page.evaluate(() => localStorage.getItem("x-space:save"))).toBe(LEGACY_V1_RAW);

	await page.locator('[data-testid="resume-game"]').click();
	await expect(page.locator('[data-screen="board"]')).toBeVisible();
	await expect(page.locator(".token-layer")).toHaveAttribute("data-ready", "true");
	const board = page.locator("[data-board]");
	await expect(board).toHaveAttribute("data-active-player", "0");
	await expect(board).toHaveAttribute("data-phase", "awaiting-end-turn");
	await expect(page.locator('[data-testid="hud"]')).toHaveAttribute(
		"data-active-controller",
		"human",
	);
	await expect(page.locator('[data-testid="ai-pilot-badge"]')).toHaveCount(0);
	await expect(page.locator('[data-roster-player="0"]')).toHaveAttribute(
		"data-controller",
		"human",
	);
	await expect(page.locator('[data-roster-player="0"]')).toContainText("640");
	await expect(page.locator('[data-roster-player="1"]')).toContainText("980");
	await expect(page.locator('[data-owner="0"]')).toHaveCount(2);
	await expect(page.locator(".log-line").filter({ hasText: "Mission launched" })).toHaveCount(1);
	await expect(page.locator(".log-line").first()).toContainText(
		"Commander 1 claims Mercury for 60 CR.",
	);

	await page.locator('[data-testid="end-turn-button"]').click();
	await expect(board).toHaveAttribute("data-active-player", "1");
	const migrated = await page.evaluate(() => {
		const raw = localStorage.getItem("x-space:save");
		return raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
	});
	const migratedState = migrated?.state as {
		round: number;
		players: { controller: string; aiProfile: string | null }[];
		ownership: ({ ownerId: number } | null)[];
	};
	const migratedConfig = migrated?.lastConfig as {
		players: { controller: string; aiProfile: string | null }[];
	};
	expect(migrated?.schemaVersion).toBe(3);
	expect(migratedState.round).toBe(4);
	expect(
		migratedState.players.every(
			(player) => player.controller === "human" && player.aiProfile === null,
		),
	).toBe(true);
	expect(
		migratedConfig.players.every(
			(player) => player.controller === "human" && player.aiProfile === null,
		),
	).toBe(true);
	expect(migratedState.ownership[1]?.ownerId).toBe(0);
	expect(migratedState.ownership[2]?.ownerId).toBe(0);
	expect(migratedState.ownership[5]?.ownerId).toBe(1);

	await page.reload();
	await expect(page.locator('[data-testid="resume-prompt"]')).toBeVisible();
	await expect(page.locator('[data-testid="resume-summary"]')).toHaveAttribute("data-round", "4");
	await page.locator('[data-testid="resume-game"]').click();
	await expect(page.locator('[data-screen="board"]')).toBeVisible();
	await expect(page.locator("[data-board]")).toHaveAttribute("data-active-player", "1");
	await expect(page.locator('[data-roster-player="0"]')).toContainText("640");
	await expectNoHorizontalOverflow(page);
});

test("legacy v2 save fixture migrates losslessly on reload and resaves as v3", async ({ page }) => {
	await page.goto("/");
	await page.evaluate((raw) => localStorage.setItem("x-space:save", raw), LEGACY_V2_RAW);
	await page.reload();
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();
	const prompt = page.locator('[data-testid="resume-prompt"]');
	await expect(prompt).toBeVisible();
	await expect(page.locator('[data-testid="resume-summary"]')).toHaveAttribute("data-round", "4");
	await expect(page.locator('[data-testid="resume-summary"]')).toHaveAttribute("data-players", "2");
	await expect(prompt).toContainText("Player 1");
	expect(await page.evaluate(() => localStorage.getItem("x-space:save"))).toBe(LEGACY_V2_RAW);

	await page.locator('[data-testid="resume-game"]').click();
	await expect(page.locator('[data-screen="board"]')).toBeVisible();
	await expect(page.locator(".token-layer")).toHaveAttribute("data-ready", "true");
	const board = page.locator("[data-board]");
	const hud = page.locator('[data-testid="hud"]');
	await expect(board).toHaveAttribute("data-active-player", "0");
	await expect(board).toHaveAttribute("data-phase", "awaiting-end-turn");
	await expect(hud).toHaveAttribute("data-active-controller", "human");
	await expect(hud).toHaveAttribute("data-ai-profile", "");
	await expect(page.locator('[data-testid="ai-pilot-badge"]')).toHaveCount(0);
	const roster0 = page.locator('[data-roster-player="0"]');
	const roster1 = page.locator('[data-roster-player="1"]');
	await expect(roster0).toHaveAttribute("data-controller", "human");
	await expect(roster0).toHaveAttribute("data-ai-profile", "");
	await expect(roster0).toContainText("640");
	await expect(roster1).toHaveAttribute("data-controller", "ai");
	await expect(roster1).toHaveAttribute("data-ai-profile", "aggressive");
	await expect(roster1).toContainText("980");
	await expect(page.locator('[data-owner="0"]')).toHaveCount(2);
	await expect(page.locator('[data-owner="1"]')).toHaveCount(1);
	await expect(page.locator(".log-line").filter({ hasText: "Mission launched" })).toHaveCount(1);
	await expect(page.locator(".log-line").first()).toContainText(
		"Commander 1 claims Mercury for 60 CR.",
	);

	await page.locator('[data-testid="end-turn-button"]').click();
	await page.evaluate(() => {
		const hook = (
			window as Window & {
				__xSpaceTest?: { cancelAi(): void };
			}
		).__xSpaceTest;
		if (!hook) throw new Error("Test hook window.__xSpaceTest is not installed");
		hook.cancelAi();
	});
	await expect(board).toHaveAttribute("data-active-player", "1");
	await expect(hud).toHaveAttribute("data-active-controller", "ai");
	await expect(hud).toHaveAttribute("data-ai-profile", "aggressive");
	const migrated = await page.evaluate(() => {
		const raw = localStorage.getItem("x-space:save");
		return raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
	});
	const migratedState = migrated?.state as {
		round: number;
		pendingAuction: unknown;
		pendingTrade: unknown;
		players: { controller: string; aiProfile: string | null; credits: number }[];
		ownership: ({ ownerId: number } | null)[];
	};
	const migratedConfig = migrated?.lastConfig as {
		players: { controller: string; aiProfile: string | null }[];
	};
	const migratedLog = migrated?.log as { text: string }[];
	expect(migrated?.schemaVersion).toBe(3);
	expect(migratedState.round).toBe(4);
	expect(migratedState.pendingAuction).toBeNull();
	expect(migratedState.pendingTrade).toBeNull();
	expect(
		migratedState.players.map((player) => [player.controller, player.aiProfile, player.credits]),
	).toEqual([
		["human", null, 640],
		["ai", "aggressive", 980],
	]);
	expect(migratedConfig.players.map((player) => [player.controller, player.aiProfile])).toEqual([
		["human", null],
		["ai", "aggressive"],
	]);
	expect(migratedState.ownership[1]?.ownerId).toBe(0);
	expect(migratedState.ownership[2]?.ownerId).toBe(0);
	expect(migratedState.ownership[5]?.ownerId).toBe(1);
	expect(migratedLog.map((entry) => entry.text)).toEqual([
		"Mission launched — 2 commanders at Earth.",
		"Commander 1 claims Mercury for 60 CR.",
		"Incoming transmission — Player 2's turn.",
	]);

	await page.reload();
	await expect(page.locator('[data-testid="resume-prompt"]')).toBeVisible();
	await expect(page.locator('[data-testid="resume-summary"]')).toHaveAttribute("data-round", "4");
	await expect(page.locator('[data-testid="resume-summary"]')).toHaveAttribute("data-players", "2");
	await page.locator('[data-testid="resume-game"]').click();
	await page.evaluate(() => {
		const hook = (
			window as Window & {
				__xSpaceTest?: { cancelAi(): void };
			}
		).__xSpaceTest;
		if (!hook) throw new Error("Test hook window.__xSpaceTest is not installed");
		hook.cancelAi();
	});
	await expect(page.locator('[data-screen="board"]')).toBeVisible();
	await expect(page.locator(".token-layer")).toHaveAttribute("data-ready", "true");
	await expect(board).toHaveAttribute("data-active-player", "1");
	await expect(roster0).toHaveAttribute("data-controller", "human");
	await expect(roster1).toHaveAttribute("data-controller", "ai");
	await expect(roster1).toHaveAttribute("data-ai-profile", "aggressive");
	await expect(roster0).toContainText("640");
	await expect(roster1).toContainText("980");
	await expectNoHorizontalOverflow(page);
});

test("Help screen documents AI Pilots, profiles, and AI speed controls", async ({ page }) => {
	await page.goto("/");
	await page.locator('[data-testid="help-button"]').click();
	const help = page.locator('[data-testid="help-screen"]');
	await expect(help).toBeVisible();
	for (const copy of [
		"AI Pilots & Auto-Pilot",
		"Conservative profile",
		"Aggressive profile",
		"All-AI spectator match",
		"AI Speed",
		"Instant",
		"Manual HUD and dialog controls lock",
	]) {
		await expect(help).toContainText(copy);
	}
	await expect(page.locator('nav[aria-label="Help sections"] a')).toHaveCount(7);
	await page.locator('[data-testid="help-close"]').click();
	await expect(help).toHaveCount(0);
});
