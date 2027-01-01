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

const versionFile = resolve(staticDir, "version.json");
const versionId = dirty ? `${sha}-dirty` : sha;

// Preserve the file's mtime when the version identity (commit + dirty flag)
// is unchanged. `builtAt` must not churn on every rebuild: downstream
// tooling (screenshot evidence freshness) compares mtimes, and a no-op
// rebuild on a clean tree should not invalidate fresh evidence.
let existingId;
try {
	if (existsSync(versionFile)) {
		existingId = JSON.parse(readFileSync(versionFile, "utf8")).sha;
	}
} catch {
	existingId = undefined;
}

if (existingId !== versionId) {
	writeFileSync(
		versionFile,
		`${JSON.stringify({ sha: versionId, builtAt: new Date().toISOString() }, null, 2)}\n`,
	);
}
