import { expect, type Page, test } from "@playwright/test";
import { CARD_CATALOG, ESCAPE_THRUSTER_ID } from "../../src/lib/engine/cards";
import { createGame } from "../../src/lib/engine/game";
import type { CardDeck, DiceRoll, GameState, SpaceIndex } from "../../src/lib/engine/types";

test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => {
		window.localStorage.setItem("space-monopoly.graphics", '"classic"');
	});
});

interface Step {
	player: number;
	space: SpaceIndex;
}

function watchErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	return errors;
}

async function startMission(
	page: Page,
	rolls: readonly DiceRoll[],
	playerCount: 2 | 3 | 4 = 2,
): Promise<void> {
	await page.goto("/?e2e=1");
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/ })).toBeVisible();
	await expect(page.locator(".briefing-copy")).toContainText("+200 CR Mission Grant");
	if (playerCount > 2) {
		await page.getByRole("button", { name: `${playerCount} PILOTS`, exact: true }).click();
	}
	const state = withSafeCards(createGame(playerCount, undefined, () => 0));
	await page.evaluate(
		(fixture) => {
			const api = window.__spaceMonopolyE2E;
			if (!api) throw new Error("E2E game seam is not installed");
			api.loadGame(fixture.state, fixture.rolls);
		},
		{ state, rolls },
	);
	await expect(page.locator("[data-game-screen]")).toBeVisible();
	await expect(page.locator(".dispatch-list")).toContainText("MISSION LAUNCHED");
	await expect(page.locator(".dispatch-list")).not.toContainText("AWAITING LAUNCH");
	await expect(page.locator('[data-board="tactical"]')).toHaveAttribute(
		"data-choreography",
		"settled",
	);
}

function withSafeCards(state: GameState): GameState {
	const first: Record<CardDeck, readonly string[]> = {
		anomaly: ["anomaly-solar-flare", "anomaly-ion-storm"],
		transmission: ["transmission-outpost-dividend", ESCAPE_THRUSTER_ID],
	};
	function pile(deck: CardDeck): GameState["decks"][CardDeck] {
		const ids = CARD_CATALOG.filter((card) => card.deck === deck).map((card) => card.id);
		return {
			draw: [...first[deck], ...ids.filter((id) => !first[deck].includes(id))],
			discard: [],
		};
	}
	return { ...state, decks: { anomaly: pile("anomaly"), transmission: pile("transmission") } };
}

function boardToken(page: Page, player: number, space: SpaceIndex) {
	return page.locator(
		`[data-board="tactical"] [data-context="board"][data-player="${player}"][data-space="${space}"]`,
	);
}

async function expectToken(page: Page, player: number, space: SpaceIndex): Promise<void> {
	await expect(page.locator('[data-board="tactical"]')).toHaveAttribute(
		"data-choreography",
		"settled",
	);
	await expect(boardToken(page, player, space)).toBeVisible();
}

async function declineOptionalLanding(page: Page): Promise<void> {
	for (let step = 0; step < 12; step += 1) {
		const pass = page.getByRole("button", { name: "PASS", exact: true });
		const skip = page.getByRole("button", { name: "SKIP", exact: true });
		const acknowledge = page.getByRole("button", { name: "ACKNOWLEDGE CARD", exact: true });
		const auction = page.locator('[data-action-dialog][data-resolution="auction"]');
		if (await acknowledge.isVisible()) {
			await acknowledge.click();
			await expect(page.locator('[data-board="tactical"]')).toHaveAttribute(
				"data-choreography",
				"settled",
			);
			continue;
		}
		if (await pass.isVisible()) {
			await pass.click();
			await page.waitForFunction(() =>
				Boolean(
					document.querySelector('[data-action-dialog][data-resolution="auction"]') ||
						document.querySelector("[data-game-screen]")?.getAttribute("data-phase") === "end-turn",
				),
			);
			continue;
		}
		if (await skip.isVisible()) {
			await skip.click();
			continue;
		}
		if (await auction.isVisible()) {
			await auction
				.locator("[data-decision-handoff]")
				.getByRole("button", { name: "Dismiss turn handoff" })
				.click();
			const panel = page.locator("[data-auction-panel]");
			const previous = await panel.getAttribute("data-current-bidder");
			await auction.getByRole("button", { name: "DROP OUT", exact: true }).click();
			await page.waitForFunction((previousBidder) => {
				const next = document.querySelector("[data-auction-panel]");
				return !next || next.getAttribute("data-current-bidder") !== previousBidder;
			}, previous);
			continue;
		}
		return;
	}
	throw new Error("Optional landing did not settle");
}

async function rollAndSettle(page: Page): Promise<void> {
	await page.getByRole("button", { name: "ROLL DICE", exact: true }).click();
	await expect(page.locator('[data-board="tactical"]')).toHaveAttribute(
		"data-choreography",
		"settled",
	);
	await declineOptionalLanding(page);
}

function recordHopStyle(page: Page): Promise<{ overflow: string; animation: string }> {
	return page.evaluate(
		() =>
			new Promise<{ overflow: string; animation: string }>((resolve) => {
				const board = document.querySelector('[data-board="tactical"]');
				if (!board) throw new Error("Hop observer could not find the board");
				const sample = () => {
					if (board.getAttribute("data-choreography") !== "flying") return;
					const token = board.querySelector('[data-context="board"][data-player="0"]');
					const svg = token?.querySelector("svg");
					if (!token || !svg) return;
					const style = getComputedStyle(svg);
					observer.disconnect();
					resolve({ overflow: getComputedStyle(token).overflow, animation: style.animationName });
				};
				const observer = new MutationObserver(sample);
				observer.observe(board, { attributes: true, attributeFilter: ["data-choreography"] });
				sample();
			}),
	);
}

function recordFlight(page: Page): Promise<Array<{ phase: string; space: string }>> {
	return page.evaluate(
		() =>
			new Promise<Array<{ phase: string; space: string }>>((resolve) => {
				const board = document.querySelector('[data-board="tactical"]');
				const token = board?.querySelector('[data-context="board"][data-player="0"]');
				if (!board || !token) throw new Error("Flight observer could not find the board token");
				const log: Array<{ phase: string; space: string }> = [];
				let sawTumble = false;
				const record = () => {
					const phase = board.getAttribute("data-choreography") ?? "unknown";
					const space = token.getAttribute("data-space") ?? "unknown";
					if (phase === "tumbling") sawTumble = true;
					log.push({ phase, space });
					if (sawTumble && phase === "settled") {
						observer.disconnect();
						resolve(log);
					}
				};
				const observer = new MutationObserver(record);
				observer.observe(board, {
					attributes: true,
					attributeFilter: ["data-choreography", "data-space"],
					subtree: true,
				});
				record();
			}),
	);
}

function recordCaptureTelemetry(
	page: Page,
): Promise<Array<{ phase: string; space: string; commander: string; trapped: boolean }>> {
	return page.evaluate(
		() =>
			new Promise<Array<{ phase: string; space: string; commander: string; trapped: boolean }>>(
				(resolve) => {
					const board = document.querySelector('[data-board="tactical"]');
					const token = board?.querySelector('[data-context="board"][data-player="0"]');
					if (!board || !token) throw new Error("Capture observer could not find the board token");
					const log: Array<{
						phase: string;
						space: string;
						commander: string;
						trapped: boolean;
					}> = [];
					let sawTumble = false;
					const record = () => {
						const phase = board.getAttribute("data-choreography") ?? "unknown";
						const space = token.getAttribute("data-space") ?? "unknown";
						if (phase === "tumbling") sawTumble = true;
						log.push({
							phase,
							space,
							commander: document.querySelector(".commander-copy p")?.textContent ?? "",
							trapped:
								document.querySelector(".fleet-chip.current")?.textContent?.includes("TRAPPED") ??
								false,
						});
						if (sawTumble && phase === "settled") {
							observer.disconnect();
							resolve(log);
						}
					};
					const observer = new MutationObserver(record);
					observer.observe(document.querySelector("[data-game-screen]") ?? board, {
						attributes: true,
						childList: true,
						attributeFilter: ["data-choreography", "data-space"],
						subtree: true,
					});
					record();
				},
			),
	);
}

function recordEffectLog(page: Page): Promise<Array<{ phase: string; effects: string[] }>> {
	return page.evaluate(
		() =>
			new Promise<Array<{ phase: string; effects: string[] }>>((resolve) => {
				const board = document.querySelector('[data-board="tactical"]');
				if (!board) throw new Error("Effect observer could not find the board");
				const log: Array<{ phase: string; effects: string[] }> = [];
				let sawMotion = false;
				const record = () => {
					const phase = board.getAttribute("data-choreography") ?? "unknown";
					if (phase !== "settled") sawMotion = true;
					const effects = [...document.querySelectorAll(".space-effect")].map((element) => {
						const kind = ["warp-exit", "earth", "warp", "capture"].find((candidate) =>
							element.classList.contains(candidate),
						);
						const space = element.closest("article")?.getAttribute("data-space") ?? "unknown";
						return `${kind ?? "unknown"}:${space}`;
					});
					log.push({ phase, effects });
					if (sawMotion && phase === "settled") {
						observer.disconnect();
						resolve(log);
					}
				};
				const observer = new MutationObserver(record);
				observer.observe(board, {
					attributes: true,
					childList: true,
					attributeFilter: ["data-choreography"],
					subtree: true,
				});
				record();
			}),
	);
}

async function expectAdjacentWrap(page: Page): Promise<void> {
	const geometry = await page.evaluate(() => {
		const from = document.querySelector('article[data-space="27"]')?.getBoundingClientRect();
		const to = document.querySelector('article[data-space="0"]')?.getBoundingClientRect();
		if (!from || !to) throw new Error("Wrap observer could not find both corner tiles");
		return {
			dx: Math.abs(from.left + from.width / 2 - (to.left + to.width / 2)),
			dy: Math.abs(from.top + from.height / 2 - (to.top + to.height / 2)),
			width: Math.max(from.width, to.width),
			height: Math.max(from.height, to.height),
		};
	});
	const vertical = geometry.dx < 2 && geometry.dy <= geometry.height + 8;
	const horizontal = geometry.dy < 2 && geometry.dx <= geometry.width + 8;
	expect(vertical || horizontal).toBe(true);
}

async function endTurn(page: Page): Promise<void> {
	await declineOptionalLanding(page);
	await page.getByRole("button", { name: "END TURN", exact: true }).click();
}

async function playSequence(page: Page, steps: readonly Step[]): Promise<void> {
	for (const [index, step] of steps.entries()) {
		await rollAndSettle(page);
		await expectToken(page, step.player, step.space);
		if (index < steps.length - 1) await endTurn(page);
	}
}

test("normal motion tumbles, settles, flies tile-by-tile, and settles on the rolled sector", async ({
	page,
}) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await startMission(page, [[6, 6]]);
	const board = page.locator('[data-board="tactical"]');
	const flightLog = recordFlight(page);
	const hopStylePromise = recordHopStyle(page);
	await expect(boardToken(page, 0, 0)).toBeVisible();
	await page.getByRole("button", { name: "ROLL DICE", exact: true }).click();
	await expect(board).toHaveAttribute("data-choreography", "tumbling");
	await expect(page.locator(".commander-copy p")).toHaveText("SECTOR 00 · HUMAN PILOT");
	const hopStyle = await hopStylePromise;
	expect(hopStyle.overflow).toBe("visible");
	expect(hopStyle.animation).toContain("ship-hop");

	const log = await flightLog;
	expect(log.some((entry) => entry.phase === "tumbling" && entry.space === "0")).toBe(true);
	expect(log.some((entry) => entry.phase === "settling" && entry.space === "0")).toBe(true);
	const flyingSpaces = log.filter((entry) => entry.phase === "flying").map((entry) => entry.space);
	expect(flyingSpaces.length).toBeGreaterThan(2);
	expect(flyingSpaces).toContain("1");
	expect(log.at(-1)).toEqual({ phase: "settled", space: "12" });
	await expectToken(page, 0, 12);
	await expect(page.locator(".dice-total strong")).toHaveText("12");
	await expect(page.locator(".dispatch-list")).toContainText("ARRIVED · SECTOR 12");
	expect(errors).toEqual([]);
});

test("a mid-flight reduced-motion change fast-forwards to the settled snapshot", async ({
	page,
}) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await startMission(page, [[6, 6]]);
	const board = page.locator('[data-board="tactical"]');
	await page.getByRole("button", { name: "ROLL DICE", exact: true }).click();
	await expect(board).toHaveAttribute("data-choreography", "flying");
	await expect(page.locator(".commander-copy p")).toContainText("EN ROUTE TO SECTOR");
	const locations = await page.evaluate(() => ({
		board: document
			.querySelector('[data-board="tactical"] [data-context="board"][data-player="0"]')
			?.getAttribute("data-space"),
		hud: document
			.querySelector('[data-context="hud"][data-player="0"]')
			?.getAttribute("data-space"),
	}));
	expect(locations.board).toBe(locations.hud);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await expect(board).toHaveAttribute("data-choreography", "settled");
	await expectToken(page, 0, 12);
	expect(errors).toEqual([]);
});

test("wrap-around crosses Earth once, pays the grant, and follows adjacent perimeter tiles", async ({
	page,
}) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await startMission(page, [
		[6, 6],
		[1, 1],
		[6, 6],
		[1, 1],
		[1, 1],
		[1, 1],
		[2, 2],
	]);
	await expectAdjacentWrap(page);
	await playSequence(page, [
		{ player: 0, space: 12 },
		{ player: 1, space: 2 },
		{ player: 0, space: 24 },
		{ player: 1, space: 4 },
		{ player: 0, space: 26 },
		{ player: 1, space: 6 },
		{ player: 0, space: 2 },
	]);
	await expect(page.locator(".credit-readout strong")).toHaveText("1,700");
	expect(errors).toEqual([]);
});

test("Wormhole Alpha warps the ship to Beta without chaining", async ({ page }) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await startMission(page, [[3, 4]]);
	await rollAndSettle(page);
	await expectToken(page, 0, 21);
	await expect(page.locator('article[data-space="7"] .tile-readout')).toHaveText("WARP TO 21");
	await expect(page.locator('article[data-space="21"] .tile-readout')).toHaveText("WARP TO 07");
	await expect(page.locator(".credit-readout strong")).toHaveText("1,500");
	expect(errors).toEqual([]);
});

test("Wormhole Beta warps to Alpha and awards the Earth crossing", async ({ page }) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await startMission(page, [
		[6, 6],
		[1, 1],
		[6, 1],
		[1, 1],
		[1, 1],
	]);
	await playSequence(page, [
		{ player: 0, space: 12 },
		{ player: 1, space: 2 },
		{ player: 0, space: 19 },
		{ player: 1, space: 4 },
		{ player: 0, space: 7 },
	]);
	await expect(page.locator(".credit-readout strong")).toHaveText("1,700");
	expect(errors).toEqual([]);
});

test("Black Hole capture, failed trapped roll, and doubles release are observable", async ({
	page,
}) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await startMission(page, [
		[6, 6],
		[1, 1],
		[1, 1],
		[1, 1],
		[1, 2],
		[1, 1],
		[2, 2],
	]);
	await playSequence(page, [
		{ player: 0, space: 12 },
		{ player: 1, space: 2 },
		{ player: 0, space: 14 },
		{ player: 1, space: 4 },
		{ player: 0, space: 14 },
		{ player: 1, space: 6 },
		{ player: 0, space: 18 },
	]);
	await expect(page.locator(".commander-copy p")).toHaveText("SECTOR 18 · HUMAN PILOT");
	expect(errors).toEqual([]);
});

test("Black Hole capture publishes trap telemetry only after the ship arrives", async ({
	page,
}) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await startMission(page, [
		[6, 6],
		[1, 1],
		[1, 1],
	]);
	await playSequence(page, [
		{ player: 0, space: 12 },
		{ player: 1, space: 2 },
	]);
	await endTurn(page);
	await page.emulateMedia({ reducedMotion: "no-preference" });
	const telemetryPromise = recordCaptureTelemetry(page);
	await page.getByRole("button", { name: "ROLL DICE", exact: true }).click();
	const telemetry = await telemetryPromise;
	const approaching = telemetry.filter((entry) => entry.phase !== "settled");
	expect(approaching.length).toBeGreaterThan(0);
	for (const entry of approaching) {
		expect(entry.commander).not.toBe("EVENT HORIZON LOCK");
		expect(entry.trapped).toBe(false);
	}
	await expectToken(page, 0, 14);
	await expect(page.locator(".commander-copy p")).toHaveText("EVENT HORIZON LOCK");
	await expect(page.locator(".fleet-chip.current")).toContainText("TRAPPED");
	expect(errors).toEqual([]);
});

test("paid fuel escape releases a trapped ship at Sector 14", async ({ page }) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await startMission(page, [
		[6, 6],
		[1, 1],
		[1, 1],
		[1, 1],
	]);
	await playSequence(page, [
		{ player: 0, space: 12 },
		{ player: 1, space: 2 },
		{ player: 0, space: 14 },
	]);
	await endTurn(page);
	await rollAndSettle(page);
	await expectToken(page, 1, 4);
	await endTurn(page);
	await page.getByRole("button", { name: /BURN 50 CR FUEL/ }).click();
	await expectToken(page, 0, 14);
	await expect(page.locator(".credit-readout strong")).toHaveText("1,450");
	await expect(page.locator(".commander-copy p")).toHaveText("SECTOR 14 · HUMAN PILOT");
	expect(errors).toEqual([]);
});

test("Beta warp tails are non-blocking and never leak into the next turn", async ({ page }) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await startMission(page, [
		[4, 5],
		[1, 1],
		[6, 6],
	]);
	await playSequence(page, [
		{ player: 0, space: 9 },
		{ player: 1, space: 2 },
	]);
	await endTurn(page);
	await page.emulateMedia({ reducedMotion: "no-preference" });
	const effectLogPromise = recordEffectLog(page);
	await page.getByRole("button", { name: "ROLL DICE", exact: true }).click();
	const effectLog = await effectLogPromise;
	expect(
		effectLog.some(
			(entry) => entry.effects.includes("warp-exit:7") && entry.effects.includes("earth:0"),
		),
	).toBe(true);
	const settledIndex = effectLog.findIndex(
		(entry, index) => index > 0 && entry.phase === "settled",
	);
	const exitIndex = effectLog.findIndex((entry) => entry.effects.includes("warp-exit:7"));
	expect(settledIndex).toBeGreaterThan(exitIndex);
	expect(
		effectLog.some(
			(entry) =>
				entry.phase === "settled" &&
				entry.effects.includes("warp-exit:7") &&
				entry.effects.includes("earth:0"),
		),
	).toBe(true);
	await expectToken(page, 0, 7);
	await expect(page.getByRole("button", { name: "END TURN", exact: true })).toBeEnabled();
	await expect(page.locator(".space-effect").first()).toBeVisible();
	await expect(page.locator(".space-effect")).toHaveCount(0);
	await endTurn(page);
	await expect(page.locator(".space-effect")).toHaveCount(0);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await expect(page.locator(".space-effect")).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("reduced-motion interruption does not duplicate an emitted Earth event", async ({ page }) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await startMission(page, [
		[6, 6],
		[1, 1],
		[6, 6],
		[1, 1],
		[1, 1],
		[1, 1],
		[2, 2],
	]);
	await playSequence(page, [
		{ player: 0, space: 12 },
		{ player: 1, space: 2 },
		{ player: 0, space: 24 },
		{ player: 1, space: 4 },
		{ player: 0, space: 26 },
		{ player: 1, space: 6 },
	]);
	await endTurn(page);
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await page.getByRole("button", { name: "ROLL DICE", exact: true }).click();
	await expect(page.locator(".dispatch-list")).toContainText("EARTH FLYBY");
	await page.emulateMedia({ reducedMotion: "reduce" });
	await expect(page.locator('[data-board="tactical"]')).toHaveAttribute(
		"data-choreography",
		"settled",
	);
	await expect(page.locator(".space-effect")).toHaveCount(0);
	const dispatch = (await page.locator(".dispatch-list").textContent()) ?? "";
	expect(dispatch.match(/EARTH FLYBY/g)).toHaveLength(1);
	expect(dispatch.match(/ARRIVED · SECTOR 02/g)).toHaveLength(1);
	expect(errors).toEqual([]);
});

test("mobile wrap transition moves the actual fleet slot along the perimeter", async ({ page }) => {
	const errors = watchErrors(page);
	await page.setViewportSize({ width: 390, height: 844 });
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await page.goto("/?e2e=1");
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/ })).toBeVisible();
	const state = createGame(2);
	const firstPlayer = state.players[0];
	if (!firstPlayer) throw new Error("Missing first player fixture");
	state.players[0] = { ...firstPlayer, position: 26 };
	await page.evaluate((fixture) => {
		const api = window.__spaceMonopolyE2E;
		if (!api) throw new Error("E2E seam is not installed");
		api.loadGame(fixture, [[1, 1]]);
	}, state);
	await expect(page.locator("[data-game-screen]")).toBeVisible();
	const samplesPromise = page.evaluate(
		() =>
			new Promise<{
				samples: Array<{ space: string; phase: string; x: number; y: number }>;
			}>((resolve, reject) => {
				const board = document.querySelector('[data-board="tactical"]');
				const slot = document.querySelector('.fleet-slot[data-player="0"]');
				const token = document.querySelector(
					'[data-board="tactical"] [data-context="board"][data-player="0"]',
				);
				if (!board || !slot || !token) {
					reject(new Error("Fleet wrap observer could not find the moving slot"));
					return;
				}
				const samples: Array<{ space: string; phase: string; x: number; y: number }> = [];
				let saw27 = false;
				let done = false;
				const sample = () => {
					if (done) return;
					const space = token.getAttribute("data-space") ?? "unknown";
					const phase = board.getAttribute("data-choreography") ?? "unknown";
					if (space === "27") saw27 = true;
					if (saw27) {
						const box = slot.getBoundingClientRect();
						samples.push({
							space,
							phase,
							x: box.left + box.width / 2,
							y: box.top + box.height / 2,
						});
					}
					if (space === "0" && phase === "settled") {
						done = true;
						resolve({ samples });
						return;
					}
					requestAnimationFrame(sample);
				};
				sample();
			}),
	);
	await page.getByRole("button", { name: "ROLL DICE", exact: true }).click();
	const { samples } = await samplesPromise;
	const transition = samples.filter((sample) => sample.space === "0" && sample.phase !== "settled");
	expect(transition.length).toBeGreaterThan(2);
	const xs = transition.map((sample) => sample.x);
	const ys = transition.map((sample) => sample.y);
	expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(3);
	expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(10);
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
	expect(errors).toEqual([]);
});

test("mobile docks stay in their tiles and shared fleet bays remain visible", async ({
	page,
}, testInfo) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await startMission(
		page,
		[
			[1, 1],
			[1, 1],
			[1, 1],
			[1, 1],
		],
		4,
	);
	const geometry = await page.evaluate(() => {
		const rect = (element: Element) => {
			const box = element.getBoundingClientRect();
			return { left: box.left, right: box.right, top: box.top, bottom: box.bottom };
		};
		const tile = document.querySelector('article[data-space="0"]');
		const bay = tile?.querySelector(".token-dock");
		const action = document.querySelector(".action-button");
		const board = document.querySelector('[data-board="tactical"]');
		if (!tile || !bay || !action || !board)
			throw new Error("Mobile dock observer could not find its elements");
		const fleetBays = [...document.querySelectorAll(".fleet-slot .fleet-dock")].map((element) => ({
			rect: rect(element),
			background: getComputedStyle(element).backgroundColor,
		}));
		const tokens = [...document.querySelectorAll(".fleet-layer [data-context='board']")].map(
			(token) => ({ player: token.getAttribute("data-player"), rect: rect(token) }),
		);
		const copyIssues = [...document.querySelectorAll("article.space-tile")]
			.filter((spaceTile) => {
				const copy = spaceTile.querySelector(".tile-copy");
				const dock = spaceTile.querySelector(".token-dock");
				const heading = spaceTile.querySelector("h3");
				const readout = spaceTile.querySelector(".tile-readout");
				if (!copy || !dock || !heading || !readout) return true;
				const copyBox = copy.getBoundingClientRect();
				const dockBox = dock.getBoundingClientRect();
				const overlaps = !(
					copyBox.right <= dockBox.left ||
					dockBox.right <= copyBox.left ||
					copyBox.bottom <= dockBox.top ||
					dockBox.bottom <= copyBox.top
				);
				return (
					overlaps ||
					copy.scrollWidth > copy.clientWidth + 1 ||
					copy.scrollHeight > copy.clientHeight + 1 ||
					heading.scrollWidth > heading.clientWidth + 1 ||
					readout.scrollWidth > readout.clientWidth + 1
				);
			})
			.map((spaceTile) => spaceTile.getAttribute("data-space"));
		return {
			board: rect(board),
			tile: rect(tile),
			bay: rect(bay),
			fleetBays,
			tokens,
			copyIssues,
			action: rect(action),
		};
	});
	expect(geometry.tokens).toHaveLength(4);
	for (const fleetBay of geometry.fleetBays) {
		expect(["transparent", "rgba(0, 0, 0, 0)"]).toContain(fleetBay.background);
	}
	expect(new Set(geometry.tokens.map((token) => `${token.rect.left}:${token.rect.top}`)).size).toBe(
		4,
	);
	if (testInfo.project.name === "mobile-chromium") {
		expect(geometry.copyIssues).toEqual([]);
		expect(geometry.tile.bottom - geometry.tile.top).toBeGreaterThanOrEqual(44);
		expect(geometry.bay.left).toBeGreaterThanOrEqual(geometry.tile.left);
		expect(geometry.bay.right).toBeLessThanOrEqual(geometry.tile.right);
		expect(geometry.bay.top).toBeGreaterThanOrEqual(geometry.tile.top);
		expect(geometry.bay.bottom).toBeLessThanOrEqual(geometry.tile.bottom);
		for (const fleetBay of geometry.fleetBays) {
			expect(fleetBay.rect.left).toBeCloseTo(geometry.bay.left, 0);
			expect(fleetBay.rect.right).toBeCloseTo(geometry.bay.right, 0);
			expect(fleetBay.rect.top).toBeCloseTo(geometry.bay.top, 0);
			expect(fleetBay.rect.bottom).toBeCloseTo(geometry.bay.bottom, 0);
		}
		expect(geometry.action.top).toBeGreaterThanOrEqual(0);
		expect(geometry.action.bottom).toBeLessThanOrEqual(844);
		expect(geometry.board.top).toBeGreaterThanOrEqual(0);
		expect(geometry.board.bottom).toBeLessThanOrEqual(844);
		expect(geometry.tile.bottom).toBeLessThanOrEqual(844);
	}
	expect(errors).toEqual([]);
});

test("mobile four-pilot fleet chips wrap without covering commander telemetry", async ({
	page,
}) => {
	const errors = watchErrors(page);
	await page.setViewportSize({ width: 390, height: 844 });
	await page.emulateMedia({ reducedMotion: "reduce" });
	await startMission(page, [], 4);
	const geometry = await page.evaluate(() => {
		const rect = (element: Element) => {
			const box = element.getBoundingClientRect();
			return { left: box.left, right: box.right, top: box.top, bottom: box.bottom };
		};
		const commander = document.querySelector(".commander-row");
		const chips = [...document.querySelectorAll(".fleet-chip")];
		if (!commander || chips.length !== 4)
			throw new Error("Fleet wrap observer could not find the four-pilot HUD");
		return {
			commander: rect(commander),
			chips: chips.map((chip) => ({
				rect: rect(chip),
				clientWidth: chip.clientWidth,
				scrollWidth: chip.scrollWidth,
			})),
			documentWidth: document.documentElement.scrollWidth,
		};
	});
	expect(geometry.documentWidth).toBeLessThanOrEqual(390);
	const firstChip = geometry.chips[0];
	const thirdChip = geometry.chips[2];
	if (!firstChip || !thirdChip) throw new Error("Missing wrapped fleet chip geometry");
	expect(thirdChip.rect.top).toBeGreaterThanOrEqual(firstChip.rect.bottom);
	for (const chip of geometry.chips) {
		expect(chip.scrollWidth).toBeLessThanOrEqual(chip.clientWidth + 1);
		expect(chip.rect.left).toBeGreaterThanOrEqual(0);
		expect(chip.rect.right).toBeLessThanOrEqual(390);
		expect(chip.rect.top).toBeGreaterThanOrEqual(geometry.commander.bottom - 1);
	}
	expect(errors).toEqual([]);
});
