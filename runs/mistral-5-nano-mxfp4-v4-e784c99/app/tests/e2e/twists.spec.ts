import { expect, type Page, test } from "@playwright/test";
import { MOTION } from "../../src/lib/components/motion/choreography";
import { CARD_CATALOG, ESCAPE_THRUSTER_ID } from "../../src/lib/engine/cards";
import { createGame, defaultPlayerSetup } from "../../src/lib/engine/game";
import type { CardDeck, GameState, PurchasableIndex, SpaceIndex } from "../../src/lib/engine/types";

test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => {
		window.localStorage.setItem("space-monopoly.graphics", '"classic"');
	});
});

function watchErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	return errors;
}

async function loadFixture(
	page: Page,
	state: GameState,
	rolls: readonly [1 | 2 | 3 | 4 | 5 | 6, 1 | 2 | 3 | 4 | 5 | 6][] = [],
): Promise<void> {
	await page.goto("/?e2e=1");
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/ })).toBeVisible();
	await page.evaluate(
		(fixture) => {
			const api = window.__spaceMonopolyE2E;
			if (!api) throw new Error("E2E seam is not installed");
			api.loadGame(fixture.state, fixture.rolls);
		},
		{ state, rolls },
	);
	await expect(page.locator("[data-game-screen]")).toBeVisible();
}

function at(state: GameState, position: SpaceIndex): GameState {
	return {
		...state,
		players: state.players.map((player) => (player.id === 0 ? { ...player, position } : player)),
	};
}

function give(
	state: GameState,
	index: PurchasableIndex,
	ownerId: number,
	mortgaged = false,
): GameState {
	return {
		...state,
		holdings: {
			...state.holdings,
			[index]: { status: "owned", ownerId, kind: "property", tier: 0, mortgaged },
		},
	};
}

function cardFixture(deck: CardDeck, cardId: string, position: SpaceIndex): GameState {
	const state = at(
		createGame(2, undefined, () => 0),
		position,
	);
	const remaining = CARD_CATALOG.filter((card) => card.deck === deck && card.id !== cardId).map(
		(card) => card.id,
	);
	return {
		...state,
		phase: "card",
		resolution: { kind: "card", playerId: 0, cardId, deck },
		decks: { ...state.decks, [deck]: { draw: [], discard: remaining } },
	};
}

async function roll(page: Page): Promise<void> {
	await page.getByRole("button", { name: "ROLL DICE", exact: true }).click();
	await expect(page.locator('[data-board="tactical"]')).toHaveAttribute(
		"data-choreography",
		"settled",
	);
}

test("Setup preserves custom seats and modifiers across Flight Manual", async ({ page }) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/?e2e=1");
	const callsign = page.getByRole("textbox", { name: "Seat 1 callsign" });
	await callsign.fill("NOVA");
	await page.getByRole("button", { name: "3 PILOTS" }).click();
	await page.getByRole("switch", { name: "Quick Start" }).click();
	await page.getByRole("button", { name: "FLIGHT MANUAL" }).click();
	await expect(page.locator("[data-help-screen]")).toBeVisible();
	await page.getByRole("button", { name: "RETURN TO BRIEFING" }).click();
	await expect(callsign).toHaveValue("NOVA");
	await expect(page.getByRole("button", { name: "3 PILOTS" })).toHaveAttribute(
		"aria-pressed",
		"true",
	);
	await expect(page.getByRole("switch", { name: "Quick Start" })).toHaveAttribute(
		"aria-checked",
		"true",
	);
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.locator("[data-game-screen]")).toBeVisible();
	await expect(page.locator(".fleet-chip")).toHaveCount(3);
	await expect(page.locator(".space-tile[data-owner]")).toHaveCount(6);
	expect(errors).toEqual([]);
});

test("Help returns to the active board without resetting its turn", async ({ page }) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await loadFixture(
		page,
		createGame(2, undefined, () => 0),
	);
	await page.getByRole("button", { name: "FLIGHT MANUAL" }).click();
	await expect(page.locator("[data-help-screen]")).toBeVisible();
	await expect(page.locator("[data-help-screen]")).toContainText("counterclockwise");
	await expect(page.locator("[data-game-screen]")).toBeHidden();
	await page.getByRole("button", { name: "RETURN TO MISSION" }).click();
	await expect(page.locator("[data-game-screen]")).toBeVisible();
	await expect(page.locator("[data-game-screen]")).toHaveAttribute("data-phase", "roll");
	await expect(page.locator(".commander-copy h2")).toHaveText("VANGUARD-1");
	expect(errors).toEqual([]);
});

test("card acknowledgement reveals the card then replays movement without another draw", async ({
	page,
}) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await loadFixture(page, cardFixture("anomaly", "anomaly-gravity-surge", 4));
	const dialog = page.locator('[data-action-dialog][data-resolution="card"]');
	await expect(dialog).toBeVisible();
	await expect(page.locator("[data-card-reveal]")).toHaveAttribute("data-revealed", "true");
	await dialog.getByRole("button", { name: "ACKNOWLEDGE CARD" }).click();
	await expect(dialog).toHaveCount(0);
	await expect(page.locator("[data-game-screen]")).toHaveAttribute("data-phase", "end-turn");
	await expect(page.locator('.fleet-slot[data-player="0"]')).toHaveAttribute("data-space", "14");
	await expect(page.locator("[data-action-dialog]")).toHaveCount(0);
	await expect(page.locator(".dispatch-list")).toContainText("Gravity Surge");
	expect(errors).toEqual([]);
});

test("normal-speed card acknowledgement measures causal flight and non-blocking capture teardown", async ({
	page,
}) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await page.addInitScript(() => {
		window.localStorage.setItem("space-monopoly.graphics", '"enhanced"');
	});
	await page.addInitScript(() => {
		const times: Record<string, number> = {};
		const mark = (key: string) => {
			if (times[key] !== undefined) return;
			times[key] = Date.now();
			document.documentElement.setAttribute(`data-motion-${key}`, String(times[key]));
		};
		const observer = new MutationObserver(() => {
			if (document.querySelector("[data-card-reveal]")) mark("mount");
			if (document.querySelector('[data-card-reveal][data-revealed="true"]')) mark("revealed");
			const ackButton = [...document.querySelectorAll("button")].find((button) =>
				button.textContent?.includes("ACKNOWLEDGE CARD"),
			);
			if (ackButton && !ackButton.disabled) mark("ready");
			const board = document.querySelector('[data-board="tactical"]');
			const phase = board?.getAttribute("data-choreography");
			if (phase === "flying") mark("flight");
			const capture = document.querySelector('[data-effect-kind="capture"]');
			if (capture) mark("capture");
			if (phase === "settled" && times.flight !== undefined && times.capture !== undefined) {
				mark("settled");
				if (!capture) mark("capture-cleared");
			}
		});
		observer.observe(document, {
			subtree: true,
			childList: true,
			attributes: true,
			attributeFilter: ["data-choreography", "data-revealed", "disabled"],
		});
		document.addEventListener(
			"click",
			(event) => {
				if (
					event.target instanceof Element &&
					event.target.closest("button")?.textContent?.includes("ACKNOWLEDGE CARD")
				) {
					mark("ack");
				}
			},
			true,
		);
	});
	await loadFixture(page, cardFixture("anomaly", "anomaly-gravity-surge", 18));
	await expect(page.locator('[data-board="tactical"]')).toHaveAttribute("data-motion", "enabled");
	const dialog = page.locator('[data-action-dialog][data-resolution="card"]');
	await expect(dialog).toBeVisible();
	const acknowledge = dialog.getByRole("button", { name: "ACKNOWLEDGE CARD" });
	await expect(acknowledge).toBeEnabled({ timeout: 2_000 });
	await acknowledge.dispatchEvent("click");
	await expect(dialog).toHaveCount(0);
	const board = page.locator('[data-board="tactical"]');
	await expect(board).toHaveAttribute("data-choreography", "settled");
	await expect(page.locator("html")).toHaveAttribute("data-motion-settled", /\d+/);
	await expect(page.locator('[data-effect-kind="capture"]')).toHaveCount(0);
	const times = await page.evaluate(() => {
		const read = (key: string) =>
			Number(document.documentElement.getAttribute(`data-motion-${key}`));
		return {
			mount: read("mount"),
			ack: read("ack"),
			flight: read("flight"),
			capture: read("capture"),
			captureCleared: read("capture-cleared"),
			revealed: read("revealed"),
			ready: read("ready"),
			settled: read("settled"),
		};
	});
	expect(times.mount).toBeGreaterThan(0);
	expect(times.ack).toBeGreaterThan(times.mount);
	expect(times.flight).toBeGreaterThan(times.ack);
	expect(times.capture).toBeGreaterThan(times.flight);
	expect(times.capture).toBeLessThan(times.settled);
	const revealMs = MOTION.cardAnticipation + MOTION.cardFlip;
	const flightMs = 4 * MOTION.hop + MOTION.arrival;
	expect(times.ack - times.mount).toBeGreaterThanOrEqual(revealMs - 100);
	expect(times.settled - times.ack).toBeGreaterThanOrEqual(flightMs - 100);
	expect(times.settled - times.mount).toBeGreaterThanOrEqual(revealMs + flightMs - 200);
	expect(times.settled - times.mount).toBeLessThanOrEqual(MOTION.ceiling);
	expect(times.captureCleared).toBeGreaterThan(times.settled);
	expect(times.captureCleared - times.capture).toBeGreaterThanOrEqual(MOTION.capture - 100);
	await expect(page.getByRole("button", { name: "END TURN", exact: true })).toBeEnabled();
	await expect(page.locator('.fleet-slot[data-player="0"]')).toHaveAttribute("data-space", "14");
	expect(errors).toEqual([]);
});

test("Flight Manual restores a revealed card without replaying its flip", async ({ page }) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await loadFixture(page, cardFixture("anomaly", "anomaly-solar-wind", 4));
	const dialog = page.locator('[data-action-dialog][data-resolution="card"]');
	await expect(page.locator("[data-card-reveal]")).toHaveAttribute("data-revealed", "true");
	await page.evaluate(() => {
		const values: string[] = [];
		const record = () => {
			const reveal = document.querySelector("[data-card-reveal]");
			if (!reveal) return;
			const value = reveal.getAttribute("data-revealed") ?? "missing";
			if (values.at(-1) !== value) values.push(value);
			document.body.dataset.cardRevealAudit = JSON.stringify(values);
		};
		record();
		new MutationObserver(record).observe(document.body, {
			subtree: true,
			childList: true,
			attributes: true,
			attributeFilter: ["data-revealed"],
		});
	});
	await dialog.getByRole("button", { name: "FLIGHT MANUAL" }).click();
	await expect(page.locator("[data-help-screen]")).toBeVisible();
	await page.getByRole("button", { name: "RETURN TO MISSION" }).click();
	await expect(dialog).toBeVisible();
	await expect(page.locator("[data-card-reveal]")).toHaveAttribute("data-revealed", "true");
	await expect(page.locator("body")).toHaveAttribute("data-card-reveal-audit", /^\["true"\]$/);
	expect(errors).toEqual([]);
});

test("round-20 End Turn publishes the Turn Limit Victory Debrief", async ({ page }) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	let state = createGame(
		2,
		{
			players: [defaultPlayerSetup(0), defaultPlayerSetup(1)],
			modifiers: { quickStart: false, turnLimit: true, hostileTakeover: false },
		},
		() => 0,
	);
	state = {
		...state,
		round: 20,
		currentPlayerIndex: 1,
		phase: "end-turn",
		resolution: null,
		players: state.players.map((player) =>
			player.id === 0 ? { ...player, credits: 2_000 } : player,
		),
	};
	await loadFixture(page, state);
	await page.getByRole("button", { name: "END TURN", exact: true }).click();
	const victory = page.locator('[data-action-dialog][data-resolution="victory"]');
	await expect(victory).toBeVisible();
	await expect(victory).toContainText("TURN LIMIT · FINAL STANDINGS");
	await expect(victory).toContainText("VANGUARD-1");
	await expect(page.locator("[data-game-screen]")).toHaveAttribute("data-phase", "victory");
	expect(errors).toEqual([]);
});

test("Hostile Takeover transfers a mortgaged tier-zero planet at double price", async ({
	page,
}) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	let state = createGame(
		2,
		{
			players: [defaultPlayerSetup(0), defaultPlayerSetup(1)],
			modifiers: { quickStart: false, turnLimit: false, hostileTakeover: true },
		},
		() => 0,
	);
	state = give(state, 2, 1, true);
	await loadFixture(page, state, [[1, 1]]);
	await roll(page);
	const dialog = page.locator('[data-action-dialog][data-resolution="takeover"]');
	await expect(dialog).toBeVisible();
	await dialog.getByRole("button", { name: "TAKE OVER · 120 CR" }).click();
	await expect(dialog).toHaveCount(0);
	await expect(page.locator('article[data-space="2"]')).toHaveAttribute("data-owner", "0");
	await expect(page.locator('article[data-space="2"]')).toHaveClass(/mortgaged/);
	await expect(page.locator(".credit-readout strong")).toHaveText("1,380");
	expect(errors).toEqual([]);
});

test("kept Escape Thrusters leave the Black Hole and are consumed", async ({ page }) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	let state = createGame(2, undefined, () => 0);
	state = {
		...state,
		players: state.players.map((player) =>
			player.id === 0
				? { ...player, position: 14, inBlackHole: true, escapeThrusters: [ESCAPE_THRUSTER_ID] }
				: player,
		),
		decks: {
			...state.decks,
			transmission: {
				draw: state.decks.transmission.draw.filter((id) => id !== ESCAPE_THRUSTER_ID),
				discard: [],
			},
		},
	};
	await loadFixture(page, state);
	await page.getByRole("button", { name: "USE THRUSTER", exact: true }).click();
	await expect(page.locator("[data-game-screen]")).toHaveAttribute("data-phase", "end-turn");
	await expect(page.getByRole("button", { name: "USE THRUSTER", exact: true })).toHaveCount(0);
	await expect(page.locator(".dispatch-list")).toContainText("Escape Thruster");
	expect(errors).toEqual([]);
});

test("turn handoff identifies the next pilot and can be dismissed", async ({ page }) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	let state = createGame(2, undefined, () => 0);
	state = { ...state, phase: "end-turn", resolution: null };
	await loadFixture(page, state);
	const initialDismiss = page.getByRole("button", { name: "Dismiss turn handoff" });
	if (await initialDismiss.isVisible()) await initialDismiss.click();
	await page.getByRole("button", { name: "END TURN", exact: true }).click();
	const handoff = page.locator('[data-turn-handoff="1"]');
	await expect(handoff).toBeVisible();
	await expect(handoff).toContainText("CASSINI-2");
	await expect(page.locator(".deck-header")).toBeHidden();
	await expect(page.locator("[data-mute-toggle]")).toBeVisible();
	const handoffBox = await handoff.boundingBox();
	const fleetBox = await page.locator(".fleet-strip").boundingBox();
	if (!handoffBox || !fleetBox) throw new Error("Handoff geometry is unavailable");
	expect(handoffBox.y + handoffBox.height).toBeLessThanOrEqual(fleetBox.y);
	await page.getByRole("button", { name: "Dismiss turn handoff" }).click();
	await expect(handoff).toHaveCount(0);
	expect(errors).toEqual([]);
});
