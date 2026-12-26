import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { readAppCss } from "./read-app-css";

/**
 * Regression guard: the center HUD must be built with the pre-installed
 * shadcn-svelte primitives (Card, Button, Badge), not custom CSS-rolled
 * controls. The milestone brief (docs/2-milestone-poc.md §5) requires it.
 */
const hud = readFileSync(new URL("./center-hud.svelte", import.meta.url), "utf8");
const page = readFileSync(new URL("../../../routes/+page.svelte", import.meta.url), "utf8");
const css = readAppCss();

describe("center HUD uses shadcn-svelte primitives", () => {
	test("imports Button from $lib/components/ui/button", () => {
		expect(hud).toMatch(
			/import\s*\{[^}]*\bButton\b[^}]*\}\s*from\s*"\$lib\/components\/ui\/button"/,
		);
	});

	test("imports Card and CardContent from $lib/components/ui/card", () => {
		expect(hud).toMatch(/import\s*\{[^}]*\bCard\b[^}]*\}\s*from\s*"\$lib\/components\/ui\/card"/);
		expect(hud).toMatch(
			/import\s*\{[^}]*\bCardContent\b[^}]*\}\s*from\s*"\$lib\/components\/ui\/card"/,
		);
	});

	test("imports Badge from $lib/components/ui/badge", () => {
		expect(hud).toMatch(/import\s*\{[^}]*\bBadge\b[^}]*\}\s*from\s*"\$lib\/components\/ui\/badge"/);
	});

	test("renders shadcn <Card>, <Button>, and <Badge> elements", () => {
		expect(hud).toMatch(/<Card[\s>]/);
		expect(hud).toMatch(/<CardContent[\s>]/);
		expect(hud).toMatch(/<Button[\s>]/);
		expect(hud).toMatch(/<Badge[\s>]/);
	});

	test("header New game control is a shadcn Button", () => {
		expect(page).toMatch(
			/import\s*\{[^}]*\bButton\b[^}]*\}\s*from\s*"\$lib\/components\/ui\/button"/,
		);
		expect(page).toMatch(/<Button[\s>]/);
	});

	test("the shipped HUD carries no custom .hud-btn CSS classes", () => {
		expect(css).not.toMatch(/\.hud-btn(?:-|\s|\b)/);
	});
});
