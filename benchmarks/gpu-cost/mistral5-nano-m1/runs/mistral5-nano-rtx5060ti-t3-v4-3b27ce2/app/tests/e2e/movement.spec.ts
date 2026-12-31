import { expect, type Page, test } from "@playwright/test";

type Scenario = {
	position: number;
	credits?: number;
	blackHole?: "free" | "trapped";
	failedRolls?: number;
};

type FlightKind = "hop" | "warp" | "capture";

interface FlightSample {
	from: string;
	to: string;
	path: string;
	duration: number;
	transforms: Array<string | undefined>;
}

async function watchFlight(page: Page, kind: FlightKind): Promise<FlightSample> {
	return page.evaluate(
		(flightKind) =>
			new Promise<FlightSample>((resolve, reject) => {
				let timeout = 0;
				const inspect = () => {
					const element = document.querySelector<HTMLElement>(
						`[data-testid^="flight-ship-"][data-flight-kind="${flightKind}"]`,
					);
					if (!element) return;
					const animation = element
						.getAnimations()
						.find((candidate) => candidate.effect instanceof KeyframeEffect);
					const effect = animation?.effect;
					if (!(effect instanceof KeyframeEffect)) return;
					const transforms = effect
						.getKeyframes()
						.map((frame) => (typeof frame.transform === "string" ? frame.transform : undefined));
					if (!transforms.some((transform) => transform?.includes("translateZ"))) return;
					observer.disconnect();
					window.clearTimeout(timeout);
					resolve({
						from: element.dataset.flightFrom ?? "",
						to: element.dataset.flightTo ?? "",
						path: element.dataset.flightPath ?? "",
						duration: Number(effect.getTiming().duration),
						transforms,
					});
				};
				const observer = new MutationObserver(inspect);
				observer.observe(document.body, { childList: true, subtree: true, attributes: true });
				timeout = window.setTimeout(() => {
					observer.disconnect();
					reject(new Error(`Timed out waiting for ${flightKind} flight animation.`));
				}, 5000);
				inspect();
			}),
		kind,
	);
}

function collectErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	return errors;
}

async function launch(page: Page, errors: string[], count?: 2 | 3 | 4): Promise<void> {
	await page.goto("/?e2e=1");
	await expect(page.getByTestId("launch-mission")).toBeVisible();
	if (count) await page.getByTestId(`player-count-${count}`).click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect.poll(() => page.evaluate(() => Boolean(window.__spaceMonopolyE2E))).toBe(true);
	expect(errors).toEqual([]);
}

async function scenario(page: Page, value: Scenario): Promise<void> {
	await page.evaluate((next) => window.__spaceMonopolyE2E?.scenario(next), value);
	await expect(page.getByTestId(`tile-${value.position}`)).toBeVisible();
}

async function roll(page: Page, dice: readonly [number, number]): Promise<void> {
	await page.evaluate((values) => window.__spaceMonopolyE2E?.roll([values[0], values[1]]), dice);
}

async function settled(page: Page): Promise<void> {
	await expect
		.poll(() => page.evaluate(() => window.__spaceMonopolyE2E?.snapshot().busy))
		.toBe(false);
	await expect(page.getByTestId("turn-action")).toHaveText(/END TURN/);
}

async function expectShip(page: Page, player: number, position: number): Promise<void> {
	await expect(page.getByTestId(`ship-${player}`)).toHaveAttribute(
		"data-space-index",
		String(position),
	);
	await expect(page.getByTestId(`tile-${position}`).getByTestId(`ship-${player}`)).toBeVisible();
}

test.describe("settled movement scenarios", () => {
	test.use({ reducedMotion: "reduce" });

	test("launches the selected four-player fleet from Setup", async ({ page }) => {
		const errors = collectErrors(page);
		await launch(page, errors, 4);
		await expect(page.locator(".fleet-chip")).toHaveCount(4);
		await expect(page.locator('.board-grid [data-testid^="ship-"]')).toHaveCount(4);
		expect(errors).toEqual([]);
	});

	test("moves tile-by-tile state through wrap-around and pays Earth", async ({ page }) => {
		const errors = collectErrors(page);
		await launch(page, errors);
		await scenario(page, { position: 26 });
		await roll(page, [2, 2]);
		await settled(page);
		await expectShip(page, 0, 2);
		const snapshot = await page.evaluate(() => window.__spaceMonopolyE2E?.snapshot());
		expect(snapshot?.players[0]?.credits).toBe(1700);
		expect(errors).toEqual([]);
	});

	test("warps Alpha to Beta without chaining", async ({ page }) => {
		const errors = collectErrors(page);
		await launch(page, errors);
		await scenario(page, { position: 5 });
		await roll(page, [1, 1]);
		await settled(page);
		await expectShip(page, 0, 21);
		expect(errors).toEqual([]);
	});

	test("warps Beta to Alpha and credits the Earth crossing", async ({ page }) => {
		const errors = collectErrors(page);
		await launch(page, errors);
		await scenario(page, { position: 19 });
		await roll(page, [1, 1]);
		await settled(page);
		await expectShip(page, 0, 7);
		const snapshot = await page.evaluate(() => window.__spaceMonopolyE2E?.snapshot());
		expect(snapshot?.players[0]?.credits).toBe(1700);
		expect(errors).toEqual([]);
	});

	test("captures at the Black Hole and releases with doubles", async ({ page }) => {
		const errors = collectErrors(page);
		await launch(page, errors);
		await scenario(page, { position: 12 });
		await roll(page, [1, 1]);
		await settled(page);
		await expectShip(page, 0, 14);
		let snapshot = await page.evaluate(() => window.__spaceMonopolyE2E?.snapshot());
		expect(snapshot?.players[0]?.blackHole).toEqual({ status: "trapped", failedRolls: 0 });

		await scenario(page, { position: 14, blackHole: "trapped" });
		await roll(page, [3, 3]);
		await settled(page);
		await expectShip(page, 0, 20);
		snapshot = await page.evaluate(() => window.__spaceMonopolyE2E?.snapshot());
		expect(snapshot?.players[0]?.blackHole).toEqual({ status: "free" });
		expect(errors).toEqual([]);
	});

	test("pays escape fuel without moving from Sector 14", async ({ page }) => {
		const errors = collectErrors(page);
		await launch(page, errors);
		await scenario(page, { position: 14, blackHole: "trapped", credits: 100 });
		await page.getByTestId("fuel-action").click();
		await expect(page.getByTestId("turn-action")).toHaveText(/END TURN/);
		await expectShip(page, 0, 14);
		const snapshot = await page.evaluate(() => window.__spaceMonopolyE2E?.snapshot());
		expect(snapshot?.players[0]?.credits).toBe(50);
		expect(snapshot?.players[0]?.blackHole).toEqual({ status: "free" });
		expect(errors).toEqual([]);
	});
});

test("normal motion shows physical dice and ordered tile hops", async ({ page }) => {
	const errors = collectErrors(page);
	await launch(page, errors);
	await scenario(page, { position: 0 });
	const flightSample = watchFlight(page, "hop");
	await roll(page, [6, 6]);
	await expect(page.getByTestId("dice-tray")).toHaveAttribute("data-motion", "tumbling");
	await expect(page.getByTestId("die-0")).toHaveClass(/tumbling/);
	await expect(page.getByTestId("die-0")).toHaveCSS("transform-style", "preserve-3d");
	const sample = await flightSample;
	expect(sample.from).toBe("0");
	expect(sample.to).toBe("1");
	expect(sample.path).toBe("0,1");
	expect(sample.duration).toBe(160);
	expect(sample.transforms.some((transform) => transform?.includes("translateZ(24px)"))).toBe(true);
	expect(sample.transforms.some((transform) => transform?.includes("rotateZ(-12deg)"))).toBe(true);
	await settled(page);
	await expectShip(page, 0, 12);
	await expect(page.getByTestId("die-0")).toHaveAttribute("data-value", "6");
	await expect(page.getByTestId("die-1")).toHaveAttribute("data-value", "6");
	await expect(page.getByTestId("dice-total")).toHaveText(/12/);
	const events = await page.evaluate(() => window.__spaceMonopolyE2E?.motionEvents() ?? []);
	const hops = events.filter((event) => event.phase === "fly");
	expect(hops.map((event) => event.position)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
	expect(events.some((event) => event.phase === "dice")).toBe(true);
	expect(events.some((event) => event.phase === "settle")).toBe(true);
	expect(events.some((event) => event.phase === "arrival")).toBe(true);
	const first = events[0];
	const last = events[events.length - 1];
	if (!first || !last) throw new Error("Missing choreography telemetry.");
	expect(last.at - first.at).toBeGreaterThanOrEqual(2500);
	expect(last.at - first.at).toBeLessThanOrEqual(3200);
	expect(errors).toEqual([]);
});

test("normal motion stages the worst-case warp with full set-piece timing", async ({ page }) => {
	const errors = collectErrors(page);
	await launch(page, errors);
	await scenario(page, { position: 23 });
	const warpSample = watchFlight(page, "warp");
	await roll(page, [6, 6]);
	const sample = await warpSample;
	expect(sample.from).toBe("7");
	expect(sample.to).toBe("21");
	expect(sample.path).toBe("7,8,9,10,11,12,13,14,15,16,17,18,19,20,21");
	expect(sample.duration).toBeGreaterThanOrEqual(750);
	expect(sample.duration).toBeLessThanOrEqual(950);
	expect(sample.transforms).toHaveLength(15);
	expect(new Set(sample.transforms).size).toBeGreaterThan(2);
	await settled(page);
	await expectShip(page, 0, 21);
	const events = await page.evaluate(() => window.__spaceMonopolyE2E?.motionEvents() ?? []);
	expect(events.filter((event) => event.phase === "fly")).toHaveLength(12);
	expect(events.some((event) => event.fx === "warp" && event.phase === "warp")).toBe(true);
	expect(events.some((event) => event.phase === "exit" && event.position === 21)).toBe(true);
	const portal = events.find((event) => event.phase === "portal" && event.fx === "warp");
	const finalHop = events.filter((event) => event.phase === "fly").at(-1);
	const warp = events.find((event) => event.phase === "warp" && event.fx === "warp");
	const exit = events.find((event) => event.phase === "exit" && event.position === 21);
	if (!portal || !warp || !exit || !finalHop) throw new Error("Missing ordered warp telemetry.");
	expect(portal.at).toBeGreaterThanOrEqual(finalHop.at);
	expect(portal.at).toBeLessThan(warp.at);
	expect(warp.at).toBeLessThan(exit.at);
	expect(events.filter((event) => event.phase === "dice").every((event) => !event.captured)).toBe(
		true,
	);
	const first = events[0];
	const last = events[events.length - 1];
	if (!first || !last) throw new Error("Missing warp telemetry.");
	// Full special set-pieces cannot fit the generic ordinary-roll ceiling;
	// assert the complete timeline instead of compressing the warp.
	expect(last.at - first.at).toBeGreaterThanOrEqual(3600);
	const snapshot = await page.evaluate(() => window.__spaceMonopolyE2E?.snapshot());
	expect(snapshot?.players[0]?.credits).toBe(1700);
	expect(errors).toEqual([]);
});

test("normal motion delays Beta Earth pulse until the warp crossing", async ({ page }) => {
	const errors = collectErrors(page);
	await launch(page, errors);
	await scenario(page, { position: 19 });
	const warpSample = watchFlight(page, "warp");
	await roll(page, [1, 1]);
	const sample = await warpSample;
	await settled(page);
	await expect(page.locator(".earth-grant")).toBeVisible();
	await expect(page.locator(".earth-grant")).toBeHidden();
	expect(sample.path).toBe("21,22,23,24,25,26,27,0,1,2,3,4,5,6,7");
	const events = await page.evaluate(() => window.__spaceMonopolyE2E?.motionEvents() ?? []);
	const warp = events.find((event) => event.phase === "warp" && event.fx === "warp");
	const earth = events.find((event) => event.phase === "earth" && event.flightKind === "warp");
	const exit = events.find((event) => event.phase === "exit" && event.position === 7);
	if (!warp || !earth || !exit) throw new Error("Missing ordered Beta warp telemetry.");
	expect(earth.position).toBe(0);
	expect(earth.step).toBe(7);
	expect(warp.at).toBeLessThan(earth.at);
	expect(earth.at).toBeLessThan(exit.at);
	expect(errors).toEqual([]);
});

test("normal motion shows accretion capture and settles the trapped token", async ({ page }) => {
	const errors = collectErrors(page);
	await launch(page, errors);
	await scenario(page, { position: 12 });
	const captureSample = watchFlight(page, "capture");
	await roll(page, [1, 1]);
	const sample = await captureSample;
	expect(sample.duration).toBeGreaterThanOrEqual(700);
	expect(sample.duration).toBeLessThanOrEqual(900);
	await settled(page);
	await expectShip(page, 0, 14);
	const events = await page.evaluate(() => window.__spaceMonopolyE2E?.motionEvents() ?? []);
	const accretion = events.find((event) => event.phase === "accretion" && event.fx === "capture");
	const finalHop = events.filter((event) => event.phase === "fly").at(-1);
	const capture = events.find((event) => event.phase === "capture" && event.fx === "capture");
	const dice = events.find((event) => event.phase === "dice");
	if (!accretion || !capture || !dice || !finalHop) {
		throw new Error("Missing ordered capture telemetry.");
	}
	expect(dice.at).toBeLessThan(accretion.at);
	expect(accretion.at).toBeGreaterThanOrEqual(finalHop.at);
	expect(accretion.at).toBeLessThan(capture.at);
	expect(dice.captured).not.toBe(true);
	expect(capture.position).toBe(14);
	expect(capture.captured).toBe(true);
	await expect(page.getByTestId("ship-0")).toHaveClass(/trapped/);
	expect(errors).toEqual([]);
});
