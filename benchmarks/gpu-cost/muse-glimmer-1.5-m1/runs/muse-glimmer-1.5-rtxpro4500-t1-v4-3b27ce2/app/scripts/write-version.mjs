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

// Idempotent: rebuilding the same HEAD/dirty state must not rewrite the
// file, or its fresh mtime would perpetually invalidate build evidence
// (screenshots) captured from that same build.
const versionPath = resolve(staticDir, "version.json");
if (existsSync(versionPath)) {
	try {
		if (JSON.parse(readFileSync(versionPath, "utf8")).sha === payload.sha) process.exit(0);
	} catch {
		// Corrupt/unreadable stamp: fall through and rewrite it.
	}
}
writeFileSync(versionPath, `${JSON.stringify(payload, null, 2)}\n`);
