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

const payload = {
	sha: dirty ? `${sha}-dirty` : sha,
	builtAt: new Date().toISOString(),
};

const target = resolve(staticDir, "version.json");

// Idempotent stamp: rebuilding the same commit leaves the file — and its
// mtime — untouched, so screenshot/layout evidence stays valid across
// no-op rebuilds. Only a changed sha (or dirty flag) rewrites it.
let skip = false;
if (existsSync(target)) {
	try {
		const existing = JSON.parse(readFileSync(target, "utf8"));
		skip = existing?.sha === payload.sha;
	} catch {
		skip = false; // Corrupt or unreadable: rewrite below.
	}
}

if (!skip) {
	writeFileSync(target, `${JSON.stringify(payload, null, 2)}\n`);
}
