import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Regression guard for the version-stamp mtime churn: `static/version.json`
 * is a watched build artifact, so no-op rebuilds must not rewrite it (the
 * rewritten mtime made screenshot evidence look stale to the completion gate).
 */

const PROJECT_ROOT = fileURLToPath(new URL("../", import.meta.url));
const SCRIPT = join(PROJECT_ROOT, "scripts", "write-version.mjs");
const VERSION_FILE = join(PROJECT_ROOT, "static", "version.json");

function stamp(): void {
	execFileSync(process.execPath, [SCRIPT], { cwd: PROJECT_ROOT, stdio: "ignore" });
}

describe("version stamp idempotency", () => {
	it("does not rewrite static/version.json when the build identity is unchanged", () => {
		stamp(); // Normalize: converge the file onto the current identity.
		const first = readFileSync(VERSION_FILE, "utf8");
		const firstMtime = statSync(VERSION_FILE).mtimeMs;

		stamp();

		expect(readFileSync(VERSION_FILE, "utf8")).toBe(first);
		expect(statSync(VERSION_FILE).mtimeMs).toBe(firstMtime);
	});

	it("stamps the current build identity with a valid builtAt timestamp", () => {
		stamp();
		const parsed: unknown = JSON.parse(readFileSync(VERSION_FILE, "utf8"));
		expect(parsed).not.toBeNull();
		const record = parsed as { sha?: unknown; builtAt?: unknown };
		expect(typeof record.sha).toBe("string");
		expect((record.sha as string).length).toBeGreaterThan(0);
		expect(typeof record.builtAt).toBe("string");
		expect(Number.isNaN(Date.parse(record.builtAt as string))).toBe(false);
	});
});
