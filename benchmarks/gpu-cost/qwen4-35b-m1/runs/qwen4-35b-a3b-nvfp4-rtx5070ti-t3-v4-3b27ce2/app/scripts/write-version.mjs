import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const staticDir = resolve(root, "static");
const target = resolve(staticDir, "version.json");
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

const identity = dirty ? `${sha}-dirty` : sha;

// Idempotent stamp: rewrite only when the build identity (sha + dirty state)
// actually changes. No-op rebuilds must not churn this file's mtime — it is a
// watched build artifact, and repeated writes would make downstream
// screenshot-evidence freshness checks look stale. `builtAt` records the last
// identity change, not the last build.
let existingSha = null;
try {
	const parsed = JSON.parse(readFileSync(target, "utf8"));
	if (typeof parsed.sha === "string") {
		existingSha = parsed.sha;
	}
} catch {
	// Missing, unreadable, or corrupt: fall through and write a fresh stamp.
}

if (existingSha !== identity) {
	const payload = {
		sha: identity,
		builtAt: new Date().toISOString(),
	};
	writeFileSync(target, `${JSON.stringify(payload, null, 2)}\n`);
}
