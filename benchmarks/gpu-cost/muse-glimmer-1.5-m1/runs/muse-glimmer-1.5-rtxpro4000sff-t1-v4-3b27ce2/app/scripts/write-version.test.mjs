import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "..");
const stamp = resolve(root, "static/version.json");

function runScript() {
	execFileSync(process.execPath, [resolve(root, "scripts/write-version.mjs")], { cwd: root });
}

describe("write-version", () => {
	it("does not rewrite the stamp when the commit is unchanged", () => {
		runScript();
		const first = { mtimeMs: statSync(stamp).mtimeMs, content: readFileSync(stamp, "utf8") };
		runScript();
		expect(statSync(stamp).mtimeMs).toBe(first.mtimeMs);
		expect(readFileSync(stamp, "utf8")).toBe(first.content);
	});

	it("stamps the current HEAD", () => {
		const head = execFileSync("git", ["rev-parse", "HEAD"], {
			cwd: root,
			encoding: "utf8",
		}).trim();
		const parsed = JSON.parse(readFileSync(stamp, "utf8"));
		expect(String(parsed.sha).replace(/-dirty$/, "")).toBe(head);
	});
});
