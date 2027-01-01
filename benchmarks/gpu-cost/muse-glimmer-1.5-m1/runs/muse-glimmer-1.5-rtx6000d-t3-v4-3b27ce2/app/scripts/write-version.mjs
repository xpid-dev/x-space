import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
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

const versionPath = resolve(staticDir, "version.json");
const id = dirty ? `${sha}-dirty` : sha;

// Rebuilding the same commit must not churn this file (or its mtime): the
// review screenshots captured after a build are freshness-gated against
// it, and a timestamp-only rewrite would make them perpetually stale.
// Only rewrite when the identified commit/dirty state actually changes.
if (existsSync(versionPath)) {
	try {
		if (JSON.parse(readFileSync(versionPath, "utf8")).sha === id) process.exit(0);
	} catch {
		// Corrupt/unreadable: fall through and rewrite.
	}
}

writeFileSync(versionPath, `${JSON.stringify({ sha: id, builtAt: new Date().toISOString() }, null, 2)}\n`);
