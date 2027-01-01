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

// Write-if-changed: rebuilding the same commit must not touch the file's
// mtime, or freshness gates see version.json as newer than the screenshots
// generated from the identical build.
const versionPath = resolve(staticDir, "version.json");
try {
	if (JSON.parse(readFileSync(versionPath, "utf8")).sha === payload.sha) process.exit(0);
} catch {
	// Missing or unreadable: fall through and write.
}
writeFileSync(versionPath, `${JSON.stringify(payload, null, 2)}\n`);
