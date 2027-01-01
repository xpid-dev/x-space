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

// Idempotent: only rewrite when the payload actually changes. A fresh
// timestamp on every build would bump the mtime and invalidate screenshot
// evidence captured from the same (unchanged) commit.
const payload = {
	sha: dirty ? `${sha}-dirty` : sha,
};
const target = resolve(staticDir, "version.json");
const next = `${JSON.stringify(payload, null, 2)}\n`;
try {
	if (readFileSync(target, "utf8") === next) process.exit(0);
} catch {
	// Missing or unreadable: write below.
}
writeFileSync(target, next);
