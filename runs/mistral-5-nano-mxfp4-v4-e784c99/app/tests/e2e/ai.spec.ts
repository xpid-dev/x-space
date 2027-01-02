import { expect, type Page, test } from "@playwright/test";
import { CARD_CATALOG } from "../../src/lib/engine/cards";
import { createGame, DEFAULT_MODIFIERS, defaultPlayerSetup } from "../../src/lib/engine/game";
import type { GameState } from "../../src/lib/engine/types";

const SAVE_KEY = "space-monopoly.save";
const AI_SPEED_KEY = "space-monopoly.ai-speed";

test.beforeEach(async ({ page }, info) => {
	if (info.project.name === "chromium") await page.setViewportSize({ width: 1440, height: 900 });
});

function errorsFor(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	return errors;
}

async function openSetup(page: Page): Promise<void> {
	await page.goto("/?e2e=1");
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/ })).toBeVisible();
	await page.waitForFunction(() => Boolean(window.__spaceMonopolyE2E));
}

async function launch(page: Page): Promise<void> {
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.locator("[data-game-screen]")).toBeVisible();
}

function aiCardState(): GameState {
	const base = createGame(
		2,
		{
			players: [
				{ ...defaultPlayerSetup(0), controller: { type: "ai", profile: "aggressive" } },
				defaultPlayerSetup(1),
			],
			modifiers: { ...DEFAULT_MODIFIERS },
		},
		() => 0,
	);
	const cardId = "anomaly-solar-flare";
	return {
		...base,
		players: base.players.map((player) => (player.id === 0 ? { ...player, position: 4 } : player)),
		phase: "card",
		resolution: { kind: "card", playerId: 0, cardId, deck: "anomaly" },
		decks: {
			...base.decks,
			anomaly: {
				draw: [],
				discard: CARD_CATALOG.filter((card) => card.deck === "anomaly" && card.id !== cardId).map(
					(card) => card.id,
				),
			},
		},
	};
}

async function auditAiCardReveal(page: Page): Promise<void> {
	await page.addInitScript(() => {
		let sawCard = false;
		let revealed = false;
		const record = () => {
			const root = document.documentElement;
			if (!root) return;
			if (document.querySelector('[data-action-dialog][data-resolution="card"]')) sawCard = true;
			const reveal = document.querySelector("[data-card-reveal]");
			if (reveal?.getAttribute("data-revealed") === "true") revealed = true;
			const phase = document.querySelector("[data-game-screen]")?.getAttribute("data-phase");
			if (sawCard && phase && phase !== "card" && !revealed) {
				root.dataset.aiCardAckBeforeReveal = "true";
			}
			root.dataset.aiCardRevealed = String(revealed);
		};
		new MutationObserver(record).observe(document, {
			subtree: true,
			childList: true,
			attributes: true,
			attributeFilter: ["data-phase", "data-revealed"],
		});
		record();
	});
}

test("mixed seats launch an autonomous turn and persist controller metadata", async ({ page }) => {
	const errors = errorsFor(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await openSetup(page);
	await page.locator('[data-setup-seat="0"] [data-controller="ai"]').click();
	await page.locator('[data-setup-seat="0"] [data-profile="aggressive"]').click();
	await expect(page.locator('[data-setup-seat="1"] [data-controller="human"]')).toHaveAttribute(
		"aria-pressed",
		"true",
	);
	await page.evaluate(() => window.__spaceMonopolyE2E?.queueDice([[1, 1]]));
	await launch(page);
	await expect(page.locator("[data-game-screen]")).toHaveAttribute("data-ai-turn", "inactive");
	const saved = await page.evaluate(
		(key) => JSON.parse(localStorage.getItem(key) ?? "{}"),
		SAVE_KEY,
	);
	expect(saved.schemaVersion).toBe(3);
	expect(saved.state.players[0].controller).toEqual({ type: "ai", profile: "aggressive" });
	expect(saved.state.players[1].controller).toEqual({ type: "human" });
	expect(errors).toEqual([]);
});

test("All-AI spectator mode can be interrupted by New Mission without errors", async ({ page }) => {
	const errors = errorsFor(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await openSetup(page);
	for (const seat of [0, 1])
		await page.locator(`[data-setup-seat="${seat}"] [data-controller="ai"]`).click();
	await launch(page);
	await expect(page.locator("[data-game-screen]")).toHaveAttribute("data-ai-turn", "active");
	await expect(page.locator("[data-command-deck]")).toContainText("AI PILOT ACTING");
	await page
		.locator("[data-command-deck]")
		.getByRole("button", { name: "NEW MISSION", exact: true })
		.click();
	await expect(page.getByRole("button", { name: "LAUNCH MISSION" })).toBeVisible();
	expect(await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY)).toBeNull();
	expect(errors).toEqual([]);
});

test("AI Speed persists across reload and Help documents autonomous controls", async ({ page }) => {
	const errors = errorsFor(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await openSetup(page);
	await launch(page);
	await page.locator("button[data-ai-speed]").click();
	await expect(page.locator("button[data-ai-speed]")).toHaveAttribute("data-ai-speed", "fast");
	expect(await page.evaluate((key) => localStorage.getItem(key), AI_SPEED_KEY)).toBe('"fast"');
	await page.getByRole("button", { name: "FLIGHT MANUAL" }).first().click();
	await expect(
		page.getByRole("heading", { name: "Autonomous flight, readable telemetry." }),
	).toBeVisible();
	await expect(page.getByText(/Normal 600 ms decision pauses/)).toBeVisible();
	await page.getByRole("button", { name: "RETURN TO MISSION" }).click();
	await page.reload();
	await page.getByRole("button", { name: "RESUME GAME", exact: true }).click();
	await expect(page.locator("button[data-ai-speed]")).toHaveAttribute("data-ai-speed", "fast");
	expect(errors).toEqual([]);
});

for (const speed of ["normal", "fast"] as const) {
	test(`AI acknowledges ${speed}-speed cards only after their reveal`, async ({ page }) => {
		const errors = errorsFor(page);
		await page.emulateMedia({ reducedMotion: "no-preference" });
		await page.addInitScript((aiSpeed) => {
			localStorage.setItem("space-monopoly.ai-speed", JSON.stringify(aiSpeed));
			localStorage.setItem("space-monopoly.graphics", '"classic"');
		}, speed);
		await auditAiCardReveal(page);
		await openSetup(page);
		await page.evaluate((fixture) => window.__spaceMonopolyE2E?.loadGame(fixture), aiCardState());
		await expect(page.locator("[data-game-screen]")).toBeVisible();
		await expect(page.locator("[data-card-reveal]")).toHaveAttribute("data-revealed", "true");
		await expect(page.locator("[data-game-screen]")).toHaveAttribute("data-phase", "end-turn");
		await expect(page.locator('[data-action-dialog][data-resolution="card"]')).toHaveCount(0);
		await expect(page.locator("html")).toHaveAttribute("data-ai-card-revealed", "true");
		await expect(page.locator("html")).not.toHaveAttribute(
			"data-ai-card-ack-before-reveal",
			"true",
		);
		expect(errors).toEqual([]);
	});
}

test("normal AI dialogs lock Human input and pause for Help", async ({ page }) => {
	const errors = errorsFor(page);
	await openSetup(page);
	await page.locator('[data-setup-seat="0"] [data-controller="ai"]').click();
	await page.evaluate(() => window.__spaceMonopolyE2E?.queueDice([[1, 1]]));
	await launch(page);
	await expect(page.locator("[data-game-screen]")).toHaveAttribute("data-phase", "purchase");
	await page.locator("[data-command-deck]").getByRole("button", { name: "FLIGHT MANUAL" }).click();
	await expect(
		page.getByRole("heading", { name: "Autonomous flight, readable telemetry." }),
	).toBeVisible();
	await expect(page.locator("[data-game-screen]")).toHaveAttribute("data-phase", "purchase");
	await page.getByRole("button", { name: "RETURN TO MISSION" }).click();
	const dialog = page.locator("[data-action-dialog]");
	await expect(dialog).toHaveAttribute("data-actions-locked", "true");
	expect(
		await dialog
			.locator(".dialog-actions")
			.evaluate((element) => element.parentElement?.hasAttribute("inert")),
	).toBe(true);
	await page.keyboard.press("Escape");
	await expect(dialog).toHaveAttribute("data-resolution", "purchase");
	await expect(page.locator("[data-game-screen]")).not.toHaveAttribute("data-phase", "purchase");
	expect(errors).toEqual([]);
});

test("AI-locked dialogs keep Fast available", async ({ page }) => {
	const errors = errorsFor(page);
	await openSetup(page);
	await page.locator('[data-setup-seat="0"] [data-controller="ai"]').click();
	await page.evaluate(() => window.__spaceMonopolyE2E?.queueDice([[1, 1]]));
	await launch(page);
	await expect(page.locator("[data-game-screen]")).toHaveAttribute("data-phase", "purchase");
	const dialog = page.locator("[data-action-dialog]");
	await dialog.locator("button[data-ai-speed]").click();
	await expect(dialog.locator("button[data-ai-speed]")).toHaveAttribute("data-ai-speed", "fast");
	await expect(page.locator(".action-overlay")).toHaveAttribute(
		"style",
		/--overlay-out-duration: 80ms/,
	);
	await expect(dialog).toHaveAttribute("style", /--dialog-out-duration: 88ms/);
	expect(errors).toEqual([]);
});

test("AI-locked dialogs keep New Mission available", async ({ page }) => {
	const errors = errorsFor(page);
	await openSetup(page);
	await page.locator('[data-setup-seat="0"] [data-controller="ai"]').click();
	await page.evaluate(() => window.__spaceMonopolyE2E?.queueDice([[1, 1]]));
	await launch(page);
	await expect(page.locator("[data-game-screen]")).toHaveAttribute("data-phase", "purchase");
	const dialog = page.locator("[data-action-dialog]");
	await expect(dialog).toHaveAttribute("data-actions-locked", "true");
	await dialog.getByRole("button", { name: "NEW MISSION" }).click();
	await expect(page.getByRole("button", { name: "LAUNCH MISSION" })).toBeVisible();
	expect(await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY)).toBeNull();
	expect(errors).toEqual([]);
});

test("legacy v1 saves migrate losslessly and are rewritten as v3", async ({ page }) => {
	const errors = errorsFor(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await openSetup(page);
	await launch(page);
	const legacy = await page.evaluate((key) => {
		const envelope = JSON.parse(localStorage.getItem(key) ?? "{}");
		const state = envelope.state;
		state.round = 7;
		state.players[0].credits = 1234;
		state.players = state.players.map((player: Record<string, unknown>) => {
			const legacyPlayer = { ...player };
			delete legacyPlayer.controller;
			return legacyPlayer;
		});
		const legacyEnvelope = { schemaVersion: 1, state };
		localStorage.setItem(key, JSON.stringify(legacyEnvelope));
		return legacyEnvelope;
	}, SAVE_KEY);
	await page.reload();
	await expect(page.getByRole("status")).toContainText("migrated to save v3");
	await page.getByRole("button", { name: "RESUME GAME", exact: true }).click();
	await expect(page.locator("[data-game-screen]")).toBeVisible();
	const migrated = await page.evaluate(
		(key) => JSON.parse(localStorage.getItem(key) ?? "{}"),
		SAVE_KEY,
	);
	expect(migrated.schemaVersion).toBe(3);
	expect(migrated.state.round).toBe(legacy.state.round);
	expect(migrated.state.players[0].credits).toBe(1234);
	expect(
		migrated.state.players.every(
			(player: { controller: { type: string } }) => player.controller.type === "human",
		),
	).toBe(true);
	expect(errors).toEqual([]);
});
