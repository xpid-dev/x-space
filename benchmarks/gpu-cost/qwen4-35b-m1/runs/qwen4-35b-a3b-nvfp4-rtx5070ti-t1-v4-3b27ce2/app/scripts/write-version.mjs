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

const identity = dirty ? `${sha}-dirty` : sha;
const versionPath = resolve(staticDir, "version.json");

// Rewrite only when the version identity (sha + dirty flag) changes. Rebuilding
// an unchanged tree must not churn the stamp's mtime: milestone-settle compares
// screenshot evidence against watched files (including version.json), and a
// rewrite after the captures would falsely flag them as stale. `builtAt`
// therefore records when this identity was first stamped.
try {
	const existing = JSON.parse(readFileSync(versionPath, "utf8"));
	if (existing?.sha === identity) {
		process.exit(0);
	}
} catch {
	// Missing/unreadable/invalid stamp — write a fresh one below.
}

const payload = {
	sha: identity,
	builtAt: new Date().toISOString(),
};
writeFileSync(versionPath, `${JSON.stringify(payload, null, 2)}\n`);
