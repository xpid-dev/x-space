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
const stamp = dirty ? `${sha}-dirty` : sha;

// Only rewrite when the version actually changes. Rewriting on every build
// (for a fresh builtAt alone) bumps the file's mtime past screenshot evidence
// captured against the same build, making the review evidence look stale.
if (existsSync(versionPath)) {
	try {
		const existing = JSON.parse(readFileSync(versionPath, "utf8"));
		if (existing.sha === stamp) process.exit(0);
	} catch {
		// Unreadable/corrupt stamp: fall through and rewrite it.
	}
}

const payload = {
	sha: stamp,
	builtAt: new Date().toISOString(),
};

writeFileSync(versionPath, `${JSON.stringify(payload, null, 2)}\n`);
