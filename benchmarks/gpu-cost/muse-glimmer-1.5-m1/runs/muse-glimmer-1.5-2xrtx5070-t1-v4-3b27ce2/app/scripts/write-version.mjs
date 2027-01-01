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

const versionPath = resolve(staticDir, "version.json");
const stamp = dirty ? `${sha}-dirty` : sha;

// Idempotent stamp: a rebuild of the same HEAD must not rewrite the file.
// Otherwise every `npm run build` bumps version.json's mtime and invalidates
// screenshot evidence generated from that same build (stale-evidence loop).
try {
	const existing = JSON.parse(readFileSync(versionPath, "utf8"));
	if (existing.sha === stamp) process.exit(0);
} catch {
	// Missing or unreadable stamp: write a fresh one below.
}

writeFileSync(
	versionPath,
	`${JSON.stringify({ sha: stamp, builtAt: new Date().toISOString() }, null, 2)}\n`,
);
