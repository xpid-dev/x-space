import { expect, test } from "@playwright/test";

test("Mission Parameters switches have visibly distinct OFF and ON states", async ({ page }) => {
	await page.goto("/");
	const quickStart = page.getByRole("switch", { name: "Quick Start" });
	const row = page.locator(".modifier-row").filter({ has: quickStart });
	await expect(quickStart).toHaveAttribute("data-state", "unchecked");
	await expect(row.locator(".modifier-state")).toHaveText("OFF");
	const offColor = await quickStart.evaluate(
		(element) => getComputedStyle(element, "::before").backgroundColor,
	);
	await quickStart.click();
	await expect(quickStart).toHaveAttribute("data-state", "checked");
	await expect(row.locator(".modifier-state")).toHaveText("ON");
	const onColor = await quickStart.evaluate(
		(element) => getComputedStyle(element, "::before").backgroundColor,
	);
	expect(onColor).not.toBe(offColor);
});
