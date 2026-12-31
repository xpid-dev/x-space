import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Deck layout stability gate — regression for QA-1 (M1 remediation, round 2).
 *
 * On portrait viewports the Command Deck is content-sized, so anything inside
 * it that changes height rescales the board under the player's eyes. Two
 * patterns shipped that defect:
 *
 *   1. The primary CTA row rendered nothing while choreography ran (both
 *      `canRoll` and `canEndTurn` gate on `busy`), collapsing ~48px of deck
 *      mid-flight and growing the board.
 *   2. The dispatch log grew with every entry (no height basis), so the deck
 *      — and therefore the board — shrank on each turn handoff.
 *
 * The gates pin the root-cause fixes: a deterministic log height basis (the
 * log is a scrollable window, never a height source) and a reserved CTA row
 * whose button stays rendered (disabled while busy) instead of vanishing.
 * Behavioral proof lives in tests/e2e/layout-stability.spec.ts.
 */

const PROJECT_ROOT = fileURLToPath(new URL("../", import.meta.url));
const DECK_FILE = join(PROJECT_ROOT, "src/lib/components/hud/CommandDeck.svelte");

function ruleBlock(source: string, selector: string): string {
	const match = new RegExp(`\\.${selector}\\s*\\{([^}]*)\\}`).exec(source);
	return match?.[1] ?? "";
}

function pxValue(block: string, property: string): number | null {
	const match = new RegExp(`${property}:\\s*(\\d+(?:\\.\\d+)?)px`).exec(block);
	return match?.[1] === undefined ? null : Number.parseFloat(match[1]);
}

describe("Command Deck layout stability (QA-1)", () => {
	const source = readFileSync(DECK_FILE, "utf8");

	it("gives the dispatch log a deterministic height basis (never content-driven)", () => {
		const logRule = ruleBlock(source, "deck-log");
		expect(logRule).not.toBe("");
		// The portrait deck is content-sized, so the log MUST carry a fixed px
		// height basis — a content-driven log (the shipped bug) grows the deck
		// and rescales the board on every turn. `flex: 0 0 auto` + `height` pins it.
		const base = pxValue(logRule, "height");
		expect(base).not.toBeNull();
		expect(base ?? -1).toBeGreaterThanOrEqual(44);
		expect(logRule).toMatch(/flex:\s*0\s+0\s+auto/);
		// The landscape center-void deck (geometry-fixed height) re-enables
		// flex filling so the log can absorb slack there without touching the board.
		const voidFill = /@media\s*\(orientation:\s*landscape\)[^{]*\{\s*\.deck-log\s*\{([^}]*)\}/.exec(
			source,
		);
		expect(voidFill).not.toBeNull();
		expect(voidFill?.[1] ?? "").toMatch(/flex:\s*1\s+1\s+auto/);
	});

	it("reserves the primary CTA row height regardless of action availability", () => {
		const ctaRule = ruleBlock(source, "deck-cta");
		expect(ctaRule).not.toBe("");
		expect(pxValue(ctaRule, "min-height") ?? -1).toBeGreaterThanOrEqual(44);
	});

	it("keeps the primary CTA rendered while busy instead of gating it away", () => {
		// The old collapse pattern: CTA branches keyed on the busy-flipped
		// `canRoll` / `canEndTurn` getters left the row empty mid-flight.
		expect(source).not.toMatch(/\{#if gameStore\.canRoll\}/);
		expect(source).not.toMatch(/gameStore\.canEndTurn/);
		// The button is phase-driven and merely disabled while choreography
		// plays, so its box (and the deck/board geometry) stays constant.
		expect(source).toContain("{#if turnAction}");
		expect(source).toContain("disabled={gameStore.busy}");
		expect(source).toContain("data-cta-slot");
	});
});
