import { expect, type Page, test } from "@playwright/test";

test.use({ reducedMotion: "reduce" });

function watchErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launch(page: Page, dice: string) {
	await page.goto(`/?dice=${dice}`);
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await page.getByRole("button", { name: /launch mission/i }).click();
	await expect(page.getByTestId("board")).toBeVisible();
}

async function roll(page: Page) {
	await page.getByRole("button", { name: /roll dice/i }).click();
}

async function endTurn(page: Page) {
	await page.getByRole("button", { name: /end turn/i }).click();
}

async function expectPos(page: Page, player: number, pos: number) {
	await expect(page.getByTestId(`player-${player}`)).toHaveAttribute("data-pos", String(pos));
}

test("setup is first screen; dice move the active ship and turns rotate", async ({ page }) => {
	const errors = watchErrors(page);
	await launch(page, "2,3;1,1");
	await expectPos(page, 0, 0);
	await expectPos(page, 1, 0);

	await roll(page);
	await expectPos(page, 0, 5);
	await expect(page.getByTestId("dice-total")).toHaveText("TOTAL 5");

	await endTurn(page);
	await roll(page);
	await expectPos(page, 1, 2);
	expect(errors).toEqual([]);
});

test("wrap-around past Earth awards +200 CR", async ({ page }) => {
	const errors = watchErrors(page);
	await launch(page, "6,6;1,1;6,6;1,1;2,3");
	await roll(page);
	await expectPos(page, 0, 12);
	await endTurn(page);
	await roll(page);
	await expectPos(page, 1, 2);
	await endTurn(page);
	await roll(page);
	await expectPos(page, 0, 24);
	await endTurn(page);
	await roll(page);
	await expectPos(page, 1, 4);
	await endTurn(page);
	await roll(page);
	await expectPos(page, 0, 1);
	await expect(page.getByTestId("player-0")).toContainText("1,700 CR");
	expect(errors).toEqual([]);
});

test("both wormholes warp forward 14, Beta passing Earth", async ({ page }) => {
	const errors = watchErrors(page);
	await launch(page, "3,4;6,6;1,1;6,3");
	await roll(page); // 0 + 7 -> 7 warp -> 21
	await expectPos(page, 0, 21);
	await expect(page.getByTestId("player-0")).toContainText("1,500 CR");
	await endTurn(page);
	await roll(page); // 0 + 12 -> 12
	await expectPos(page, 1, 12);
	await endTurn(page);
	await roll(page); // 21 + 2 -> 23
	await expectPos(page, 0, 23);
	await endTurn(page);
	await roll(page); // 12 + 9 -> 21 warp -> 7, passes Earth
	await expectPos(page, 1, 7);
	await expect(page.getByTestId("player-1")).toContainText("1,700 CR");
	expect(errors).toEqual([]);
});

test("Black Hole traps, failed roll holds, doubles escape", async ({ page }) => {
	const errors = watchErrors(page);
	await launch(page, "6,6;1,1;1,1;1,1;1,2;1,1;2,2");
	await roll(page); // p0 -> 12
	await expectPos(page, 0, 12);
	await endTurn(page);
	await roll(page); // p1 -> 2
	await expectPos(page, 1, 2);
	await endTurn(page);
	await roll(page); // p0 -> 14 trapped
	await expectPos(page, 0, 14);
	await expect(page.getByTestId("player-0")).toContainText("BLACK HOLE");
	await endTurn(page);
	await roll(page); // p1 -> 4
	await expectPos(page, 1, 4);
	await endTurn(page);
	await roll(page); // p0 non-doubles: stays trapped
	await expectPos(page, 0, 14);
	await expect(page.getByTestId("player-0")).toContainText("BLACK HOLE");
	await endTurn(page);
	await roll(page); // p1 -> 6
	await expectPos(page, 1, 6);
	await endTurn(page);
	await roll(page); // p0 doubles: escape -> 18
	await expectPos(page, 0, 18);
	await expect(page.getByTestId("player-0")).not.toContainText("BLACK HOLE");
	expect(errors).toEqual([]);
});

test("paying 50 CR fuel escapes the Black Hole, then the ship can roll", async ({ page }) => {
	const errors = watchErrors(page);
	await launch(page, "6,6;1,1;1,1;1,2");
	await roll(page); // p0 -> 12
	await endTurn(page);
	await roll(page); // p1 -> 2
	await endTurn(page);
	await roll(page); // p0 -> 14 trapped
	await expectPos(page, 0, 14);
	await page.getByTestId("pay-fuel").click();
	await expect(page.getByTestId("player-0")).toContainText("1,450 CR");
	await expect(page.getByTestId("player-0")).not.toContainText("BLACK HOLE");
	await roll(page); // p0 still to move: 14 + 3 -> 17
	await expectPos(page, 0, 17);
	expect(errors).toEqual([]);
});
