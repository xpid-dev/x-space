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

// Idempotent: if the recorded SHA/dirty state is unchanged, keep the
// existing file (and its builtAt) untouched. Rewriting a fresh timestamp
// on every build would make static/version.json newer than review
// screenshots taken against the same build, flagging them stale.
const versionPath = resolve(staticDir, "version.json");
let unchanged = false;
if (existsSync(versionPath)) {
	try {
		unchanged = JSON.parse(readFileSync(versionPath, "utf8")).sha === payload.sha;
	} catch {
		unchanged = false;
	}
}
if (!unchanged) {
	writeFileSync(versionPath, `${JSON.stringify(payload, null, 2)}\n`);
}
