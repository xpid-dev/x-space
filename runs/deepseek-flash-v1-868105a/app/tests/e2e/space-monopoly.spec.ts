import { expect, type Page, test } from "@playwright/test";

type Dice = readonly [number, number];

function watchErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(`console: ${message.text()}`);
	});
	return errors;
}

/**
 * Replace Math.random with a deterministic dice sequence. The engine consumes
 * two random values per 2d6 roll, so map dice faces back onto the [0, 1) range.
 */
async function primeDice(page: Page, rolls: readonly Dice[]): Promise<void> {
	const values = rolls.flatMap(([first, second]) => [(first - 0.5) / 6, (second - 0.5) / 6]);
	await page.evaluate((sequence) => {
		let index = 0;
		Math.random = () => {
			const value = sequence[index % sequence.length] ?? 0.5;
			index += 1;
			return value;
		};
	}, values);
}

async function openGame(page: Page): Promise<string[]> {
	const errors = watchErrors(page);
	await page.goto("/");
	await expect(page.getByTestId("board")).toBeVisible();
	return errors;
}

async function rollRaw(page: Page): Promise<void> {
	const rollButton = page.getByTestId("roll-button");
	await expect(rollButton).toBeEnabled();
	await rollButton.click();
}

type SettledPhase = "purchase" | "takeover" | "upgrade" | "liquidation" | "end";

/** Wait until the roll resolves into exactly one actionable state. */
async function waitForSettled(page: Page): Promise<SettledPhase> {
	for (let attempt = 0; attempt < 4; attempt += 1) {
		if (await page.getByTestId("card-dialog").isVisible()) {
			await page.getByTestId("dismiss-card-button").click();
			await expect(page.getByTestId("card-dialog")).toBeHidden();
			continue;
		}

		await expect
			.poll(
				async () => {
					if (await page.getByTestId("card-dialog").isVisible()) return "card";
					if (await page.getByTestId("liquidation-dialog").isVisible()) return "liquidation";
					if (await page.getByTestId("purchase-dialog").isVisible()) return "purchase";
					if (await page.getByTestId("takeover-dialog").isVisible()) return "takeover";
					if (await page.getByTestId("upgrade-dialog").isVisible()) return "upgrade";
					if (await page.getByTestId("end-turn-button").isEnabled()) return "end";
					return "pending";
				},
				{ timeout: 5_000, message: "the turn should settle after rolling" },
			)
			.not.toBe("pending");

		if (await page.getByTestId("card-dialog").isVisible()) continue;
		if (await page.getByTestId("liquidation-dialog").isVisible()) return "liquidation";
		if (await page.getByTestId("purchase-dialog").isVisible()) return "purchase";
		if (await page.getByTestId("takeover-dialog").isVisible()) return "takeover";
		if (await page.getByTestId("upgrade-dialog").isVisible()) return "upgrade";
		return "end";
	}

	throw new Error("The card prompt did not settle after four dismissals.");
}

/** Roll, dismiss any optional economy prompt, and leave the turn ready to end. */
async function roll(page: Page): Promise<void> {
	await rollRaw(page);
	const phase = await waitForSettled(page);
	if (phase === "purchase") {
		await page.getByTestId("pass-property-button").click();
		await expect(page.getByTestId("purchase-dialog")).toBeHidden();
	}
	if (phase === "upgrade") {
		await page.getByTestId("finish-upgrade-button").click();
		await expect(page.getByTestId("upgrade-dialog")).toBeHidden();
	}
	if (phase !== "liquidation") {
		await expect(page.getByTestId("end-turn-button")).toBeEnabled();
	}
}

async function endTurn(page: Page): Promise<void> {
	const endButton = page.getByTestId("end-turn-button");
	await expect(endButton).toBeEnabled();
	await endButton.click();
	await expect(page.getByTestId("roll-button")).toBeEnabled();
}

function tokenAt(page: Page, space: number, player: number) {
	return page.locator(`[data-space-index="${space}"] [data-testid="token-p${player}"]`);
}

test("renders 28 labeled spaces with 2x2 token stacks and all four pilots", async ({ page }) => {
	const errors = await openGame(page);

	await expect(page.locator("[data-space-index]")).toHaveCount(28);
	await expect(page.locator('[data-space-index="0"]')).toContainText("Earth");
	await expect(page.locator('[data-space-index="7"]')).toContainText("Wormhole Alpha");
	await expect(page.locator('[data-space-index="14"]')).toContainText("Black Hole");
	await expect(page.locator('[data-space-index="21"]')).toContainText("Wormhole Beta");
	await expect(page.locator('[data-space-index="27"]')).toContainText("The Moon");

	await expect(tokenAt(page, 0, 0)).toBeVisible();
	await expect(tokenAt(page, 0, 1)).toBeVisible();
	await expect(page.locator('[data-testid^="token-p"]')).toHaveCount(2);

	await page.getByTestId("new-game-4").click();
	await expect(page.locator('[data-testid^="token-p"]')).toHaveCount(4);
	for (let player = 0; player < 4; player += 1) {
		await expect(tokenAt(page, 0, player)).toBeVisible();
		await expect(page.getByTestId(`roster-p${player}`)).toBeAttached();
	}

	expect(errors).toEqual([]);
});

test("rolls dice, moves the active ship, and rotates 2-player turns", async ({ page }) => {
	const errors = await openGame(page);
	await primeDice(page, [
		[1, 2],
		[2, 3],
	]);

	await roll(page);
	await expect(page.getByTestId("dice-total")).toHaveText("3");
	await expect(page.getByTestId("active-player")).toHaveAttribute("data-position", "3");
	await expect(tokenAt(page, 3, 0)).toBeVisible();

	await endTurn(page);
	await expect(page.getByTestId("active-player")).toHaveAttribute("data-player-id", "1");
	await expect(tokenAt(page, 0, 1)).toBeVisible();

	await roll(page);
	await expect(page.getByTestId("active-player")).toHaveAttribute("data-position", "5");
	await expect(tokenAt(page, 5, 1)).toBeVisible();

	await endTurn(page);
	await expect(page.getByTestId("active-player")).toHaveAttribute("data-player-id", "0");

	expect(errors).toEqual([]);
});

test("wraps from space 26 to 2 and awards the Earth Mission Grant", async ({ page }) => {
	const errors = await openGame(page);
	await primeDice(page, [
		[6, 6],
		[1, 1],
		[6, 6],
		[1, 1],
		[1, 1],
		[1, 1],
		[1, 3],
	]);

	await roll(page);
	await endTurn(page);
	await roll(page);
	await endTurn(page);
	await roll(page);
	await endTurn(page);
	await roll(page);
	await endTurn(page);
	await roll(page);
	await endTurn(page);
	await roll(page);
	await endTurn(page);
	await roll(page);

	await expect(page.getByTestId("active-player")).toHaveAttribute("data-position", "2");
	await expect(page.getByTestId("active-player")).toHaveAttribute("data-credits", "1700");
	await expect(tokenAt(page, 2, 0)).toBeVisible();
	await expect(page.locator('[data-kind="grant"]').first()).toContainText("Mission Grant");

	expect(errors).toEqual([]);
});

test("warps Wormhole Alpha to Wormhole Beta without passing Earth", async ({ page }) => {
	const errors = await openGame(page);
	await primeDice(page, [
		[2, 3],
		[1, 1],
		[1, 1],
	]);

	await roll(page);
	await endTurn(page);
	await roll(page);
	await endTurn(page);
	await roll(page);

	await expect(page.getByTestId("active-player")).toHaveAttribute("data-position", "21");
	await expect(page.getByTestId("active-player")).toHaveAttribute("data-credits", "1500");
	await expect(tokenAt(page, 21, 0)).toBeVisible();
	await expect(page.getByTestId("latest-log")).toContainText("warped 14 spaces");

	expect(errors).toEqual([]);
});

test("warps Wormhole Beta to Alpha, passing Earth for a 200 CR grant", async ({ page }) => {
	const errors = await openGame(page);
	await primeDice(page, [
		[6, 6],
		[1, 1],
		[3, 4],
		[1, 1],
		[1, 1],
	]);

	await roll(page);
	await endTurn(page);
	await roll(page);
	await endTurn(page);
	await roll(page);
	await endTurn(page);
	await roll(page);
	await endTurn(page);
	await roll(page);

	await expect(page.getByTestId("active-player")).toHaveAttribute("data-position", "7");
	await expect(page.getByTestId("active-player")).toHaveAttribute("data-credits", "1700");
	await expect(tokenAt(page, 7, 0)).toBeVisible();
	await expect(page.getByTestId("latest-log")).toContainText("Mission Grant");

	expect(errors).toEqual([]);
});

test("traps a landing ship in the Black Hole and releases it by paying fuel", async ({ page }) => {
	const errors = await openGame(page);
	await primeDice(page, [
		[6, 6],
		[1, 1],
		[1, 1],
	]);

	await roll(page);
	await endTurn(page);
	await roll(page);
	await endTurn(page);
	await roll(page);

	await expect(page.getByTestId("active-player")).toHaveAttribute("data-position", "14");
	await expect(page.getByTestId("active-player")).toHaveAttribute("data-trapped", "true");
	await expect(page.getByTestId("black-hole-status")).toHaveAttribute("data-trapped", "true");
	await expect(page.getByTestId("black-hole-status")).toContainText("Event Horizon");
	await expect(page.getByTestId("pay-fuel-button")).toBeVisible();

	await page.getByTestId("pay-fuel-button").click();
	await expect(page.getByTestId("active-player")).toHaveAttribute("data-trapped", "false");
	await expect(page.getByTestId("active-player")).toHaveAttribute("data-credits", "1450");
	await expect(page.getByTestId("black-hole-status")).toHaveAttribute("data-trapped", "false");
	await expect(page.getByTestId("pay-fuel-button")).toBeHidden();

	expect(errors).toEqual([]);
});

test("escapes the Black Hole with doubles and moves the rolled distance", async ({ page }) => {
	const errors = await openGame(page);
	await primeDice(page, [
		[6, 6],
		[1, 1],
		[1, 1],
	]);

	await roll(page);
	await endTurn(page);
	await roll(page);
	await endTurn(page);
	await roll(page);
	await expect(page.getByTestId("active-player")).toHaveAttribute("data-trapped", "true");
	await endTurn(page);

	await primeDice(page, [[1, 1]]);
	await roll(page);
	await endTurn(page);

	await primeDice(page, [[3, 3]]);
	await roll(page);

	await expect(page.getByTestId("active-player")).toHaveAttribute("data-trapped", "false");
	await expect(page.getByTestId("active-player")).toHaveAttribute("data-position", "20");
	await expect(page.getByTestId("active-player")).toHaveAttribute("data-credits", "1500");
	await expect(tokenAt(page, 20, 0)).toBeVisible();

	expect(errors).toEqual([]);
});

/* ------------------------------------------------------------------ *
 * Milestone 2: economy, upgrades, liquidation, bankruptcy, victory
 * ------------------------------------------------------------------ */

const BOARD_SIZE = 28;
const BLACK_HOLE = 14;

function warp(index: number): number {
	if (index === 7) return 21;
	if (index === 21) return 7;
	return index;
}

/** BFS over dice sums (2–12), accounting for wormholes and avoiding the Black Hole. */
function planSums(from: number, to: number): number[] {
	if (from === to) return [];
	const previous = new Map<number, { from: number; sum: number }>();
	const visited = new Set<number>([from]);
	const queue: number[] = [from];

	while (queue.length > 0) {
		const current = queue.shift() as number;
		for (let sum = 2; sum <= 12; sum += 1) {
			const landed = (current + sum) % BOARD_SIZE;
			if (landed === BLACK_HOLE && to !== BLACK_HOLE) continue;
			const next = warp(landed);
			if (visited.has(next)) continue;
			visited.add(next);
			previous.set(next, { from: current, sum });
			if (next === to) {
				const path: number[] = [];
				let cursor = to;
				while (cursor !== from) {
					const step = previous.get(cursor);
					if (!step) throw new Error(`Broken dice path from ${from} to ${to}`);
					path.unshift(step.sum);
					cursor = step.from;
				}
				return path;
			}
			queue.push(next);
		}
	}

	throw new Error(`No dice path from ${from} to ${to}`);
}

function diceForSum(sum: number): Dice {
	const first = Math.min(6, sum - 1);
	return [first, sum - first];
}

async function primeSum(page: Page, sum: number): Promise<void> {
	await primeDice(page, [diceForSum(sum)]);
}

async function activeId(page: Page): Promise<number> {
	return Number(await page.getByTestId("active-player").getAttribute("data-player-id"));
}

async function activePosition(page: Page): Promise<number> {
	return Number(await page.getByTestId("active-player").getAttribute("data-position"));
}

async function buildEveryUpgrade(page: Page, max: number): Promise<number> {
	const buildButton = page.getByTestId("build-upgrade-button");
	let built = 0;
	for (let level = 0; level < max; level += 1) {
		if (!(await buildButton.isVisible())) break;
		await buildButton.click();
		built += 1;
	}
	const finishButton = page.getByTestId("finish-upgrade-button");
	if (await finishButton.isVisible()) {
		await finishButton.click();
	}
	await expect(page.getByTestId("upgrade-dialog")).toBeHidden();
	return built;
}

/** Take one turn moving toward `target`, buying/building only on arrival. */
async function stepToward(
	page: Page,
	target: number,
	options: { buyAtTarget?: boolean; buildAtTarget?: number } = {},
): Promise<{ reached: boolean; phase: SettledPhase }> {
	const position = await activePosition(page);
	const sums = planSums(position, target);
	if (sums.length === 0) throw new Error(`Already at ${target}`);
	await primeSum(page, sums[0] as number);
	await rollRaw(page);

	const phase = await waitForSettled(page);
	const reached = (await activePosition(page)) === target;

	if (phase === "purchase") {
		const buy = reached && options.buyAtTarget === true;
		await (buy
			? page.getByTestId("buy-property-button")
			: page.getByTestId("pass-property-button")
		).click();
		await expect(page.getByTestId("purchase-dialog")).toBeHidden();
	} else if (phase === "upgrade") {
		if (reached && options.buildAtTarget) {
			await buildEveryUpgrade(page, options.buildAtTarget);
		} else {
			await page.getByTestId("finish-upgrade-button").click();
			await expect(page.getByTestId("upgrade-dialog")).toBeHidden();
		}
	}

	return { reached, phase };
}

test("claims a planet, shows ownership, and collect rent automatically", async ({ page }) => {
	const errors = await openGame(page);
	await primeDice(page, [
		[1, 1],
		[1, 1],
	]);

	await rollRaw(page);
	await expect(page.getByTestId("purchase-dialog")).toBeVisible();
	await expect(page.getByTestId("purchase-dialog")).toContainText("Venus");
	await expect(page.getByTestId("purchase-dialog")).toContainText("80 CR");
	await expect(page.getByTestId("purchase-credits")).toContainText("1500 CR");

	await page.getByTestId("buy-property-button").click();
	await expect(page.getByTestId("purchase-dialog")).toBeHidden();
	await expect(page.getByTestId("end-turn-button")).toBeEnabled();

	await expect(page.getByTestId("active-player")).toHaveAttribute("data-credits", "1420");
	await expect(page.getByTestId("owner-2")).toContainText("P1");
	await expect(page.locator('[data-space-index="2"]')).toHaveAttribute("data-owner-id", "0");
	await expect(page.locator('[data-space-index="2"]')).toHaveAttribute("data-upgrades", "0");
	await expect(page.locator('[data-kind="purchase"]').first()).toContainText(
		"claimed Venus for 80 CR",
	);

	await endTurn(page);
	await roll(page);

	await expect(page.getByTestId("active-player")).toHaveAttribute("data-player-id", "1");
	await expect(page.getByTestId("active-player")).toHaveAttribute("data-credits", "1480");
	await expect(page.getByTestId("roster-p0")).toContainText("1440");
	await expect(page.locator('[data-kind="rent"]').first()).toContainText("paid 20 CR rent");

	expect(errors).toEqual([]);
});

test("builds Outposts on landing and caps at three without the color pair", async ({ page }) => {
	const errors = await openGame(page);
	await primeDice(page, [
		[1, 1],
		[1, 1],
		[5, 6],
		[1, 2],
		[5, 6],
		[1, 4],
		[1, 5],
	]);

	// P1 buys Venus.
	await rollRaw(page);
	await expect(page.getByTestId("purchase-dialog")).toBeVisible();
	await page.getByTestId("buy-property-button").click();
	await expect(page.getByTestId("purchase-dialog")).toBeHidden();
	await endTurn(page);

	// P2 pays rent on Venus.
	await roll(page);
	await endTurn(page);

	// P1 passes on Europa, then on Triangulum.
	await roll(page);
	await endTurn(page);
	await roll(page);
	await endTurn(page);
	await roll(page);
	await endTurn(page);
	await roll(page);
	await endTurn(page);

	// P1 loops back to Venus and lands on the owned planet.
	await rollRaw(page);
	await expect(page.getByTestId("upgrade-dialog")).toBeVisible();
	await expect(page.getByTestId("upgrade-dialog")).toContainText("Venus");

	const buildButton = page.getByTestId("build-upgrade-button");
	await expect(buildButton).toContainText("Build Outpost 1");
	await buildButton.click();
	await expect(page.locator('[data-space-index="2"]')).toHaveAttribute("data-upgrades", "1");
	await expect(buildButton).toContainText("Build Outpost 2");
	await buildButton.click();
	await expect(buildButton).toContainText("Build Outpost 3");
	await buildButton.click();

	await expect(page.getByTestId("upgrade-dialog")).toBeHidden();
	await expect(page.getByTestId("end-turn-button")).toBeEnabled();
	await expect(page.getByTestId("active-player")).toHaveAttribute("data-credits", "1490");
	await expect(page.locator('[data-space-index="2"]')).toHaveAttribute("data-upgrades", "3");
	await expect(page.getByTestId("upgrades-2")).toHaveAttribute("data-level", "3");
	await expect(page.locator('[data-testid="upgrades-2"] .upgrade-pip.is-filled')).toHaveCount(3);
	await expect(page.locator('[data-kind="upgrade"]').first()).toContainText("Outpost 3");

	expect(errors).toEqual([]);
});

test("starbase rent forces liquidation, bankruptcy, and the victory modal", async ({ page }) => {
	test.setTimeout(28_000);
	const errors = await openGame(page);

	type Stage = "gateway" | "moon" | "loop" | "upgrade" | "done";
	let stage: Stage = "gateway";
	let p2Approach = false;
	let finished = false;

	for (let turn = 0; turn < 80 && !finished; turn += 1) {
		if (await page.getByTestId("victory-dialog").isVisible()) break;

		const id = await activeId(page);

		if (id === 0) {
			if (stage === "done") {
				await primeSum(page, 4);
				await roll(page);
			} else {
				const target = stage === "gateway" || stage === "loop" ? 26 : 27;
				const result = await stepToward(page, target, {
					buyAtTarget: stage === "gateway" || stage === "moon",
					buildAtTarget: stage === "upgrade" ? 4 : 0,
				});
				if (result.phase === "liquidation") {
					throw new Error("The winning pilot should not face liquidation.");
				}
				if (result.reached) {
					if (stage === "gateway") stage = "moon";
					else if (stage === "moon") stage = "loop";
					else if (stage === "loop") stage = "upgrade";
					else if (stage === "upgrade") stage = "done";
				}
			}

			if (stage === "done" && !p2Approach) {
				p2Approach = true;
				await expect(page.locator('[data-space-index="27"]')).toHaveAttribute("data-upgrades", "4");
				await expect(page.locator('[data-space-index="26"]')).toHaveAttribute("data-owner-id", "0");
				await expect(page.getByTestId("owner-27")).toContainText("P1");
			}
		} else if (p2Approach) {
			const result = await stepToward(page, 27);
			if (result.phase === "liquidation") {
				await page.getByTestId("declare-bankruptcy-button").click();
				await expect(page.getByTestId("victory-dialog")).toBeVisible();
				finished = true;
				break;
			}
		} else {
			await primeSum(page, 4);
			await roll(page);
		}

		if (await page.getByTestId("liquidation-dialog").isVisible()) {
			await page.getByTestId("declare-bankruptcy-button").click();
			await expect(page.getByTestId("victory-dialog")).toBeVisible();
			finished = true;
			break;
		}

		await endTurn(page);
	}

	await expect(page.getByTestId("victory-dialog")).toBeVisible();
	await expect(page.getByTestId("victory-winner")).toContainText("Vega");
	await expect(page.getByTestId("standing-p1")).toContainText("Eliminated");
	await expect(page.getByTestId("victory-new-game-2")).toBeVisible();

	await page.getByTestId("victory-new-game-2").click();
	await expect(page.getByTestId("victory-dialog")).toBeHidden();
	await expect(page.getByTestId("active-player")).toHaveAttribute("data-player-id", "0");

	expect(errors).toEqual([]);
});
