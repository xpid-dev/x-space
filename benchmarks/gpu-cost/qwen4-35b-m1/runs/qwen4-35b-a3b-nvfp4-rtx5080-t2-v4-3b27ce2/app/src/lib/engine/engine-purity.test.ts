/**
 * Engine purity gate: src/lib/engine/ must stay headless — zero Svelte,
 * SvelteKit, store, UI, DOM, timer, or wall-clock imports/usages. This is the
 * mechanical enforcement of docs/ENGINEERING.md §1 (eslint covers the same
 * ground statically; this test also catches comment-hidden runtime leaks).
 */
import { describe, expect, it } from "vitest";

const FORBIDDEN_IMPORTS = [
	/\bsvelte\b/,
	/\$app\b/,
	/\$lib\/(stores|components|audio)\b/,
	/\.\.\/(stores|components)/,
];
const FORBIDDEN_GLOBALS = [
	/\bwindow\b/,
	/\bdocument\b/,
	/\blocalStorage\b/,
	/\bsessionStorage\b/,
	/\bsetTimeout\b/,
	/\bsetInterval\b/,
	/\brequestAnimationFrame\b/,
	/\bMath\.random\b/,
	/\bDate\.now\b/,
	/\bperformance\b/,
	/\bcrypto\.randomUUID\b/,
];

/** Raw sources of every non-test engine module, with comments stripped. */
function engineSources(): { name: string; code: string }[] {
	const raw = import.meta.glob<string>("./*.ts", { query: "?raw", import: "default", eager: true });
	return Object.entries(raw)
		.filter(([name]) => !name.endsWith(".test.ts"))
		.map(([name, code]) => ({
			name,
			code: code.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/[^\n]*/g, " "),
		}));
}

describe("engine purity", () => {
	it("scans the expected engine modules", () => {
		const names = engineSources()
			.map((s) => s.name)
			.sort();
		expect(names).toEqual(["./board.ts", "./game.ts", "./types.ts"]);
	});

	it("has no Svelte/SvelteKit/store/UI imports", () => {
		for (const { name, code } of engineSources()) {
			for (const pattern of FORBIDDEN_IMPORTS) {
				expect(code, `${name} must not reference ${pattern}`).not.toMatch(pattern);
			}
		}
	});

	it("has no DOM, timer, or wall-clock globals", () => {
		for (const { name, code } of engineSources()) {
			for (const pattern of FORBIDDEN_GLOBALS) {
				expect(code, `${name} must not reference ${pattern}`).not.toMatch(pattern);
			}
		}
	});
});
