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

const currentSha = dirty ? `${sha}-dirty` : sha;

// Idempotent: rebuilding the same commit must not rewrite version.json.
// A fresh mtime on every build makes the file look "modified" to the
// milestone-settle evidence check (static/** is watched), perpetually
// staling screenshots taken after the build. Skip when sha is unchanged.
const versionPath = resolve(staticDir, "version.json");
if (existsSync(versionPath)) {
	try {
		if (JSON.parse(readFileSync(versionPath, "utf8")).sha === currentSha) process.exit(0);
	} catch {
		// Corrupt/unreadable version.json: fall through and rewrite it.
	}
}

const payload = {
	sha: currentSha,
	builtAt: new Date().toISOString(),
};

writeFileSync(versionPath, `${JSON.stringify(payload, null, 2)}\n`);
