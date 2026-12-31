import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const staticDir = resolve(root, "static");
mkdirSync(staticDir, { recursive: true });

let sha = "unknown";
let committedAt = "";
let dirty = false;
try {
	sha = execSync("git rev-parse HEAD", { cwd: root, stdio: ["ignore", "pipe", "ignore"] })
		.toString()
		.trim();
	// Deterministic per commit (never wall-clock): repeated builds on the same
	// tree produce byte-identical output, so the mtime stays stable and
	// downstream evidence freshness checks (review screenshots) don't churn.
	committedAt = execSync("git log -1 --format=%cI", {
		cwd: root,
		stdio: ["ignore", "pipe", "ignore"],
	})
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
	committedAt,
};

const target = resolve(staticDir, "version.json");
const next = `${JSON.stringify(payload, null, 2)}\n`;
let current = "";
try {
	current = readFileSync(target, "utf8");
} catch {
	// First build: file missing.
}
if (current !== next) {
	writeFileSync(target, next);
}
