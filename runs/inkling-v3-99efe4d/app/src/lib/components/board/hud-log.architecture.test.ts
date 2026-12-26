import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

/**
 * Regression guard (REV-1 / QA-1): the activity log in center-hud.svelte
 * must key its {#each} on the monotonic entry id, never on the entry text.
 * Log entries are content strings that legitimately repeat within the bounded
 * window, and Svelte throws each_key_duplicate (a page error) when keyed on
 * the text. This pins the contract so a future edit cannot reintroduce it.
 */
const hud = readFileSync(new URL("./center-hud.svelte", import.meta.url), "utf8");

function extractEachBlock(source: string): string {
	const match = source.match(/\{#each\s+logEntries[\s\S]*?\{\/each\}/);
	return match ? match[0] : "";
}

describe("activity log keys on unique entry ids", () => {
	test("the {#each} block exists", () => {
		expect(extractEachBlock(hud)).not.toBe("");
	});

	test("the key expression is entry.id (never entry or entry.text)", () => {
		const block = extractEachBlock(hud);
		expect(block).toMatch(/\(\s*entry\.id\s*\)/);
		expect(block).not.toMatch(/\(\s*entry\s*\)/);
		expect(block).not.toMatch(/\(\s*entry\.text\s*\)/);
	});

	test("the rendered content reads entry.text, not a bare entry", () => {
		const block = extractEachBlock(hud);
		expect(block).toMatch(/\{entry\.text\}/);
		expect(block).not.toMatch(/\{entry\}/);
	});
});
