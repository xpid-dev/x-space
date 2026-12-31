import { expect, type Page, test } from "@playwright/test";
import { expectSettled, openScenario, roll, scenarioAt, watchErrors } from "./helpers";

interface FlightEntry {
	ms: number;
	position: string;
	credits: string;
	effect: string;
	earth: string;
	busy: string;
	motion: string;
	animation: string;
}

async function recordFlight(page: Page): Promise<void> {
	await page.evaluate(() => {
		const board = document.querySelector('[data-testid="board"]');
		const screen = document.querySelector('[data-testid="game-screen"]');
		if (!board || !screen) throw new Error("Flight observations require the game screen");
		const entries: FlightEntry[] = [];
		const started = Date.now();
		const record = () => {
			const ship = document.querySelector('[data-testid="ship-player-1"]');
			const fleet = document.querySelector('[data-testid="fleet-player-1"]');
			const entry = {
				ms: Date.now() - started,
				position: ship?.getAttribute("data-position") ?? "none",
				credits: fleet?.getAttribute("data-credits") ?? "none",
				effect: screen.getAttribute("data-effect") ?? "none",
				earth: screen.getAttribute("data-earth-pulse") ?? "false",
				busy: screen.getAttribute("data-busy") ?? "false",
				motion: screen.getAttribute("data-motion") ?? "idle",
				animation: ship ? getComputedStyle(ship).animationName : "none",
			};
			const previous = entries[entries.length - 1];
			if (
				!previous ||
				previous.position !== entry.position ||
				previous.credits !== entry.credits ||
				previous.effect !== entry.effect ||
				previous.earth !== entry.earth ||
				previous.busy !== entry.busy ||
				previous.motion !== entry.motion ||
				previous.animation !== entry.animation
			) {
				entries.push(entry);
				document.documentElement.dataset.flightLog = JSON.stringify(entries);
			}
		};
		record();
		new MutationObserver(record).observe(board, {
			subtree: true,
			childList: true,
			attributes: true,
			attributeFilter: ["data-position", "data-credits", "data-turns", "class"],
		});
		new MutationObserver(record).observe(screen, {
			attributes: true,
			attributeFilter: ["data-effect", "data-earth-pulse", "data-motion", "data-busy"],
		});
	});
}

async function flightLog(page: Page): Promise<FlightEntry[]> {
	return page.evaluate(
		() => JSON.parse(document.documentElement.dataset.flightLog ?? "[]") as FlightEntry[],
	);
}

function uniquePositions(entries: FlightEntry[]): string[] {
	return entries.reduce<string[]>((positions, entry) => {
		if (positions[positions.length - 1] !== entry.position) positions.push(entry.position);
		return positions;
	}, []);
}

test.describe("reduced-motion movement scenarios", () => {
	test.use({ reducedMotion: "reduce" });

	test("moves a ship and hands off to the next commander", async ({ page }) => {
		const errors = watchErrors(page);
		await openScenario(page, scenarioAt(0));
		await roll(page, [2, 3]);
		await expectSettled(page, "player-1", 5, 1500);
		await page.getByRole("button", { name: "End Turn", exact: true }).click();
		await expect(page.locator('[data-testid="fleet-player-2"]')).toHaveAttribute(
			"data-current",
			"true",
		);
		expect(errors).toEqual([]);
	});

	test("wraps through Earth and awards one mission grant", async ({ page }) => {
		const errors = watchErrors(page);
		await openScenario(page, scenarioAt(26));
		await roll(page, [2, 2]);
		await expectSettled(page, "player-1", 2, 1700);
		expect(errors).toEqual([]);
	});

	test("warps Alpha to Beta without chaining", async ({ page }) => {
		const errors = watchErrors(page);
		await openScenario(page, scenarioAt(0));
		await roll(page, [3, 4]);
		await expectSettled(page, "player-1", 21, 1500);
		expect(errors).toEqual([]);
	});

	test("warps Beta to Alpha and collects the Earth grant", async ({ page }) => {
		const errors = watchErrors(page);
		await openScenario(page, scenarioAt(19));
		await roll(page, [1, 1]);
		await expectSettled(page, "player-1", 7, 1700);
		expect(errors).toEqual([]);
	});

	test("captures a ship in the Black Hole and rotates the trapped seat", async ({ page }) => {
		const errors = watchErrors(page);
		await openScenario(page, scenarioAt(8));
		await roll(page, [3, 3]);
		await expectSettled(page, "player-1", 14, 1500);
		await expect(page.locator('[data-testid="fleet-player-1"]')).toHaveAttribute(
			"data-status",
			"black-hole",
		);
		await expect(page.locator('[data-testid="fleet-player-1"]')).toHaveAttribute("data-turns", "0");
		await page.getByRole("button", { name: "End Turn", exact: true }).click();
		await expect(page.locator('[data-testid="fleet-player-2"]')).toHaveAttribute(
			"data-current",
			"true",
		);
		expect(errors).toEqual([]);
	});

	test("releases a trapped ship on doubles", async ({ page }) => {
		const errors = watchErrors(page);
		await openScenario(page, scenarioAt(14, { status: { kind: "black-hole", turns: 1 } }));
		await roll(page, [3, 3]);
		await expectSettled(page, "player-1", 20, 1500);
		await expect(page.locator('[data-testid="fleet-player-1"]')).toHaveAttribute(
			"data-status",
			"active",
		);
		expect(errors).toEqual([]);
	});

	test("burns manual fuel before a normal escape roll", async ({ page }) => {
		const errors = watchErrors(page);
		await openScenario(page, scenarioAt(14, { status: { kind: "black-hole", turns: 1 } }));
		await page.getByRole("button", { name: "Burn 50 CR Fuel", exact: true }).click();
		await expect(page.locator('[data-testid="fleet-player-1"]')).toHaveAttribute(
			"data-credits",
			"1450",
		);
		await expect(page.locator('[data-testid="fleet-player-1"]')).toHaveAttribute(
			"data-status",
			"active",
		);
		await roll(page, [1, 2]);
		await expectSettled(page, "player-1", 17, 1450);
		expect(errors).toEqual([]);
	});

	test("auto-pays the third failed escape roll", async ({ page }) => {
		const errors = watchErrors(page);
		await openScenario(page, scenarioAt(14, { status: { kind: "black-hole", turns: 2 } }));
		await roll(page, [2, 3]);
		await expectSettled(page, "player-1", 19, 1450);
		await expect(page.locator('[data-testid="fleet-player-1"]')).toHaveAttribute(
			"data-status",
			"active",
		);
		expect(errors).toEqual([]);
	});

	test("surfaces insufficient fuel without going negative", async ({ page }) => {
		const errors = watchErrors(page);
		await openScenario(
			page,
			scenarioAt(14, { credits: 49, status: { kind: "black-hole", turns: 1 } }),
		);
		await page.getByRole("button", { name: "Burn 50 CR Fuel", exact: true }).click();
		await expect(page.locator('[data-testid="fleet-player-1"]')).toHaveAttribute(
			"data-credits",
			"49",
		);
		await expect(page.getByRole("status")).toContainText("insufficient credits");
		expect(errors).toEqual([]);
	});
});

test.describe("normal-motion choreography", () => {
	test.use({ reducedMotion: "no-preference" });

	test("tumbles dice and settles a twelve-sector flight within the assertion budget", async ({
		page,
	}) => {
		const errors = watchErrors(page);
		await openScenario(page, scenarioAt(0));
		await page
			.locator('[data-testid="ship-player-1"]')
			.evaluate((element) => element.setAttribute("data-flight-identity", "persistent"));
		await page.evaluate(() => {
			const board = document.querySelector('[data-testid="board"]');
			if (!board) throw new Error("Board is unavailable");
			const positions: string[] = [];
			const hopAnimations: Record<string, boolean> = {};
			const record = () => {
				const ship = document.querySelector('[data-testid="ship-player-1"]');
				const position = ship?.getAttribute("data-position");
				const flightId = ship?.getAttribute("data-flight-id");
				if (ship && flightId) hopAnimations[flightId] = ship.getAnimations().length > 0;
				if (position && position !== "0" && positions[positions.length - 1] !== position) {
					positions.push(position);
				}
				document.documentElement.dataset.flightPositions = positions.join(",");
				document.documentElement.dataset.hopAnimations = JSON.stringify(hopAnimations);
			};
			record();
			new MutationObserver(record).observe(board, {
				subtree: true,
				childList: true,
				attributes: true,
				attributeFilter: ["data-position", "data-flight-id"],
			});
		});
		await roll(page, [6, 6]);
		await expect(page.locator('[data-testid="game-screen"]')).toHaveAttribute("data-busy", "true");
		await page.waitForFunction(
			() =>
				(document.querySelector('[data-flight-token="player-1"]')?.getAnimations().length ?? 0) > 0,
		);
		await expectSettled(page, "player-1", 12, 1500);
		await expect(page.locator('[data-testid="ship-player-1"]')).toHaveAttribute(
			"data-flight-identity",
			"persistent",
		);
		const flightPositions = await page.evaluate(
			() => document.documentElement.dataset.flightPositions?.split(",") ?? [],
		);
		expect(flightPositions).toEqual(Array.from({ length: 12 }, (_, index) => String(index + 1)));
		const hopAnimations = await page.evaluate(
			() =>
				JSON.parse(document.documentElement.dataset.hopAnimations ?? "{}") as Record<
					string,
					boolean
				>,
		);
		expect(Object.keys(hopAnimations)).toHaveLength(12);
		for (let id = 1; id <= 12; id += 1) expect(hopAnimations[String(id)]).toBe(true);
		expect(errors).toEqual([]);
	});

	test("warps through the entry and paired exit with a vector", async ({ page }) => {
		const errors = watchErrors(page);
		await openScenario(page, scenarioAt(0));
		await recordFlight(page);
		await roll(page, [3, 4]);
		await page.waitForFunction(() => {
			const screen = document.querySelector('[data-testid="game-screen"]');
			const token = document.querySelector('[data-flight-token="player-1"]');
			return (
				screen?.getAttribute("data-effect") === "warp" && (token?.getAnimations().length ?? 0) > 0
			);
		});
		const warpToken = page.locator('[data-flight-token="player-1"]');
		const warpStart = await warpToken.evaluate((element) => getComputedStyle(element).transform);
		await page.waitForFunction((start) => {
			const token = document.querySelector('[data-flight-token="player-1"]');
			if (!token) throw new Error("Warp token is unavailable");
			return getComputedStyle(token).transform !== start;
		}, warpStart);
		await expectSettled(page, "player-1", 21, 1500);
		await expect(page.locator('[data-testid="game-screen"]')).toHaveAttribute(
			"data-effect",
			"none",
		);
		const entries = await flightLog(page);
		const warpEffectStart = entries.find((entry) => entry.effect === "warp");
		const arrival = entries.find((entry) => entry.motion === "arrival");
		expect(warpEffectStart?.position).toBe("7");
		expect(arrival?.position).toBe("21");
		expect(arrival?.animation).toContain("ship-arrival");
		expect(arrival?.busy).toBe("true");
		expect(entries.some((entry) => entry.motion === "idle" && entry.ms > (arrival?.ms ?? 0))).toBe(
			true,
		);
		expect(uniquePositions(entries)).toEqual([
			"0",
			...Array.from({ length: 7 }, (_, index) => String(index + 1)),
			"21",
		]);
		expect(errors).toEqual([]);
	});

	test("keeps a twelve-step warp approach within the blocking budget", async ({ page }) => {
		const errors = watchErrors(page);
		await openScenario(page, scenarioAt(23));
		await recordFlight(page);
		await roll(page, [6, 6]);
		await expectSettled(page, "player-1", 21, 1700);
		await expect(page.locator('[data-testid="game-screen"]')).toHaveAttribute(
			"data-effect",
			"none",
		);
		const entries = await flightLog(page);
		expect(uniquePositions(entries)).toEqual([
			"23",
			"24",
			"25",
			"26",
			"27",
			"0",
			"1",
			"2",
			"3",
			"4",
			"5",
			"6",
			"7",
			"21",
		]);
		const busyStart = entries.find((entry) => entry.busy === "true");
		const busyEnd = entries.find(
			(entry) => entry.busy === "false" && entry.ms > (busyStart?.ms ?? 0),
		);
		expect(busyStart).toBeDefined();
		expect(busyEnd).toBeDefined();
		if (!busyStart || !busyEnd) throw new Error("Warp timing was not observed");
		expect(busyEnd.ms - busyStart.ms).toBeLessThan(3200);
		expect(errors).toEqual([]);
	});

	test("keeps special and handoff Earth pulses alive for their full beats", async ({ page }) => {
		const errors = watchErrors(page);
		await openScenario(page, scenarioAt(19));
		await recordFlight(page);
		await roll(page, [1, 1]);
		await expectSettled(page, "player-1", 7, 1700);
		await expect(page.locator('[data-testid="game-screen"]')).toHaveAttribute(
			"data-earth-pulse",
			"false",
		);
		const entries = await flightLog(page);
		expect(uniquePositions(entries)).toEqual(["19", "20", "21", "0", "7"]);
		const warpStart = entries.find((entry) => entry.effect === "warp");
		const pulseStart = entries.find((entry) => entry.earth === "true");
		const pulseEnd = entries.find(
			(entry) => entry.earth === "false" && entry.ms > (pulseStart?.ms ?? 0),
		);
		expect(warpStart?.earth).toBe("false");
		expect(warpStart?.credits).toBe("1500");
		expect(pulseStart).toBeDefined();
		expect(pulseEnd).toBeDefined();
		if (!pulseStart || !pulseEnd) throw new Error("Earth pulse was not observed");
		expect(pulseStart.position).toBe("0");
		expect(pulseStart.credits).toBe("1700");
		expect(pulseEnd.ms - pulseStart.ms).toBeGreaterThanOrEqual(600);

		// A normal Earth landing leaves the pulse ambient at handoff. End Turn must
		// not cancel it, and the same full treatment must remain observable.
		await openScenario(page, scenarioAt(23));
		await recordFlight(page);
		await roll(page, [2, 3]);
		await expectSettled(page, "player-1", 0, 1700);
		await expect(page.locator('[data-testid="game-screen"]')).toHaveAttribute(
			"data-earth-pulse",
			"true",
		);
		await page.getByRole("button", { name: "End Turn", exact: true }).click();
		await expect(page.locator('[data-testid="fleet-player-2"]')).toHaveAttribute(
			"data-current",
			"true",
		);
		await expect(page.locator('[data-testid="game-screen"]')).toHaveAttribute(
			"data-earth-pulse",
			"true",
		);
		await roll(page, [1, 2]);
		await expect(page.locator('[data-testid="game-screen"]')).toHaveAttribute(
			"data-earth-pulse",
			"true",
		);
		await expectSettled(page, "player-2", 3, 1500);
		await expect(page.locator('[data-testid="game-screen"]')).toHaveAttribute(
			"data-earth-pulse",
			"false",
		);
		const handoffEntries = await flightLog(page);
		const handoffStart = handoffEntries.find((entry) => entry.earth === "true");
		const handoffEnd = handoffEntries.find(
			(entry) => entry.earth === "false" && entry.ms > (handoffStart?.ms ?? 0),
		);
		expect(handoffStart).toBeDefined();
		expect(handoffEnd).toBeDefined();
		if (!handoffStart || !handoffEnd) throw new Error("Handoff Earth pulse was not observed");
		expect(handoffEnd.ms - handoffStart.ms).toBeGreaterThanOrEqual(600);
		expect(errors).toEqual([]);
	});

	test("stages capture at the Black Hole and shows arrival before handoff", async ({ page }) => {
		const errors = watchErrors(page);
		await openScenario(page, scenarioAt(2));
		await recordFlight(page);
		await roll(page, [6, 6]);
		await expectSettled(page, "player-1", 14, 1500);
		await expect(page.locator('[data-testid="game-screen"]')).toHaveAttribute(
			"data-effect",
			"none",
		);
		const entries = await flightLog(page);
		expect(uniquePositions(entries)).toEqual([
			"2",
			...Array.from({ length: 12 }, (_, index) => String(index + 3)),
		]);
		const captureStart = entries.find((entry) => entry.effect === "black-hole");
		const captureArrival = entries.find((entry) => entry.motion === "arrival");
		const captureEnd = entries.find(
			(entry) => entry.effect === "none" && entry.ms > (captureStart?.ms ?? 0),
		);
		expect(captureStart?.position).toBe("14");
		expect(captureArrival?.position).toBe("14");
		expect(captureArrival?.animation).toContain("ship-arrival");
		expect(captureArrival?.busy).toBe("true");
		expect(captureEnd).toBeDefined();
		if (!captureStart || !captureEnd || !captureArrival) {
			throw new Error("Capture effect or arrival was not observed");
		}
		expect(captureArrival.ms).toBeLessThan(captureEnd.ms);
		expect(captureEnd.ms - captureStart.ms).toBeGreaterThanOrEqual(600);
		const busyStart = entries.find((entry) => entry.busy === "true");
		const busyEnd = entries.find(
			(entry) => entry.busy === "false" && entry.ms > (busyStart?.ms ?? 0),
		);
		expect(busyStart).toBeDefined();
		expect(busyEnd).toBeDefined();
		if (!busyStart || !busyEnd) throw new Error("Flight timing was not observed");
		expect(busyEnd.ms - busyStart.ms).toBeLessThan(3200);
		expect(errors).toEqual([]);
	});

	test("settles immediately when reduced motion is enabled during flight", async ({ page }) => {
		const errors = watchErrors(page);
		await openScenario(page, scenarioAt(0));
		await roll(page, [6, 6]);
		await expect(page.locator('[data-testid="game-screen"]')).toHaveAttribute("data-busy", "true");
		await page.emulateMedia({ reducedMotion: "reduce" });
		await expectSettled(page, "player-1", 12, 1500);
		await expect(page.locator('[data-testid="game-screen"]')).toHaveAttribute(
			"data-motion",
			"idle",
		);
		expect(errors).toEqual([]);
	});

	test("new mission cancels an in-flight turn cleanly", async ({ page }) => {
		const errors = watchErrors(page);
		await openScenario(page, scenarioAt(0));
		await roll(page, [6, 6]);
		await expect(page.locator('[data-testid="game-screen"]')).toHaveAttribute("data-busy", "true");
		await page.getByRole("button", { name: "New Mission", exact: true }).click();
		await expect(page.locator('[data-testid="setup-screen"]')).toBeVisible();
		await expect(page.locator('[data-testid="game-screen"]')).toHaveCount(0);
		await page.getByRole("button", { name: /Launch Mission/ }).click();
		await expect(page.locator('[data-testid="game-screen"]')).toBeVisible();
		expect(errors).toEqual([]);
	});
});
