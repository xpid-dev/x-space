import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const staticDir = resolve(root, "static");
mkdirSync(staticDir, { recursive: true });

let sha = "unknown";
let dirty = false;
try {
	sha = execSync("git rev-parse HEAD", { cwd: root, stdio: ["ignore", "pipe", "ignore"] })
		.toString()
		.trim();
	const status = execSync("git status --porcelain", {
		cwd: root,
		stdio: ["ignore", "pipe", "ignore"],
	})
		.toString()
		.trim();
	dirty = status.length > 0;
} catch {
	// Not a git checkout or git unavailable
}

const payload = {
	sha: dirty ? `${sha}-dirty` : sha,
};
const next = `${JSON.stringify(payload, null, 2)}\n`;
const target = resolve(staticDir, "version.json");

// Idempotent stamp: only rewrite when the revision actually changes. Rebuilds
// on the same commit must not touch static/version.json — static/** is an
// evidence-watch path, and mtime churn there invalidates .harness/review
// captures (the completion gate's own probe build would otherwise always
// make them "stale"). builtAt was dropped for determinism; the deploy sha
// is the version identity (docs/2-milestone-poc.md §DoD only requires the
// artifact to exist).
let prev = null;
try {
	prev = readFileSync(target, "utf8");
} catch {
	// First build: no previous stamp to compare against.
}
if (prev !== next) {
	writeFileSync(target, next);
}
