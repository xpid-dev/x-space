import { expect, test } from "@playwright/test";
import {
	activeState,
	endTurn,
	forceDice,
	launchMatch,
	rollAndSettle,
	settled,
	tokenSpace,
	trackErrors,
} from "./helpers";

test.describe("movement choreography", () => {
	test("rolls, warps via Wormhole Alpha, wraps past Earth, and grants +200", async ({ page }) => {
		const errors = trackErrors(page);
		await launchMatch(page, 2);

		// p1: 3+4 = 7 → lands on Wormhole Alpha → warps to Sector 21.
		await forceDice(page, 3, 4);
		await rollAndSettle(page);
		await expect(page.locator('[data-player-id="p1"]')).toHaveAttribute("data-space", "21");
		let { player } = await activeState(page);
		expect(player?.position).toBe(21);

		await endTurn(page);

		// p2: 2+3 = 5 → Sector 5 (Mars).
		await forceDice(page, 2, 3);
		await rollAndSettle(page);
		expect(await tokenSpace(page, "p2")).toBe(5);

		await endTurn(page);

		// p1 from 21: 2+4 = 6 → Sector 27 (The Moon).
		await forceDice(page, 2, 4);
		await rollAndSettle(page);
		expect(await tokenSpace(page, "p1")).toBe(27);

		await endTurn(page);

		// p2 from 5: 4+4 = 8 → Sector 13 (Europa).
		await forceDice(page, 4, 4);
		await rollAndSettle(page);
		expect(await tokenSpace(page, "p2")).toBe(13);

		await endTurn(page);

		// p1 from 27: 1+1 = 2 → wraps 27 → 0 → 1, crossing Earth: +200 CR once.
		await forceDice(page, 1, 1);
		await rollAndSettle(page);
		expect(await tokenSpace(page, "p1")).toBe(1);
		({ player } = await activeState(page));
		expect(player?.credits).toBe(1700);
		expect(player?.position).toBe(1);

		expect(errors).toEqual([]);
	});

	test("warps via Wormhole Beta with the Earth grant, then traps and releases in the Black Hole", async ({
		page,
	}) => {
		const errors = trackErrors(page);
		await launchMatch(page, 2);

		// p1: 6+6 = 12 → Sector 12 (Jupiter).
		await forceDice(page, 6, 6);
		await rollAndSettle(page);
		expect(await tokenSpace(page, "p1")).toBe(12);
		await endTurn(page);

		// p2: 1+2 = 3 → Sector 3 (Andromeda galaxy gate).
		await forceDice(page, 1, 2);
		await rollAndSettle(page);
		expect(await tokenSpace(page, "p2")).toBe(3);
		await endTurn(page);

		// p1: 4+5 = 9 → 12 + 9 = 21 → Wormhole Beta warps to 7, passing Earth (+200).
		await forceDice(page, 4, 5);
		await rollAndSettle(page);
		expect(await tokenSpace(page, "p1")).toBe(7);
		let { player } = await activeState(page);
		expect(player?.position).toBe(7);
		expect(player?.credits).toBe(1700);
		await endTurn(page);

		// p2: 2+2 = 4 → Sector 7 (also warps to 21 — paired portal, no double grant).
		await forceDice(page, 2, 2);
		await rollAndSettle(page);
		expect(await tokenSpace(page, "p2")).toBe(21);
		await endTurn(page);

		// p1 from 7: 3+4 = 7 → 14 → Black Hole capture.
		await forceDice(page, 3, 4);
		await rollAndSettle(page);
		({ player } = await activeState(page));
		expect(player?.position).toBe(14);
		expect(player?.inBlackHole).toBe(true);
		await expect(page.getByTestId("trapped-p1")).toBeVisible();
		await endTurn(page);

		// p2 from 21: 5+5 = 10 → 31 % 28 = Sector 3 (no wormhole on this landing).
		await forceDice(page, 5, 5);
		await rollAndSettle(page);
		expect(await tokenSpace(page, "p2")).toBe(3);
		await endTurn(page);

		// p1 trapped: 2+2 doubles → freed and moved to 18.
		await forceDice(page, 2, 2);
		await rollAndSettle(page);
		({ player } = await activeState(page));
		expect(player?.inBlackHole).toBe(false);
		expect(player?.position).toBe(18);
		await expect(page.getByTestId("trapped-p1")).toHaveCount(0);

		expect(errors).toEqual([]);
	});

	test("prefers-reduced-motion collapses the turn to instant settled state", async ({ page }) => {
		const errors = trackErrors(page);
		await page.emulateMedia({ reducedMotion: "reduce" });
		await launchMatch(page, 2);

		await forceDice(page, 3, 4);
		await page.getByTestId("roll-dice").click();
		// Under reduced motion every beat is 0ms — the token lands immediately.
		await settled(page);
		await expect(page.locator('[data-player-id="p1"]')).toHaveAttribute("data-space", "21");
		const { player } = await activeState(page);
		expect(player?.position).toBe(21);

		expect(errors).toEqual([]);
	});
});
