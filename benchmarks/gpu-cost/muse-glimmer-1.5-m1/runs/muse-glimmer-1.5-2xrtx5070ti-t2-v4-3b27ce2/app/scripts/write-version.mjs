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
	builtAt: new Date().toISOString(),
};

// Idempotent: rewriting on every build (fresh builtAt) bumps the file's mtime
// past already-captured .harness/review screenshots, marking them stale even
// though nothing changed. Skip the write when the stamp signature is unchanged.
const target = resolve(staticDir, "version.json");
try {
	if (JSON.parse(readFileSync(target, "utf8")).sha === payload.sha) process.exit(0);
} catch {
	// Missing or malformed stamp — write a fresh one.
}
writeFileSync(target, `${JSON.stringify(payload, null, 2)}\n`);
