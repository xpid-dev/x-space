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

const identity = dirty ? `${sha}-dirty` : sha;
const target = resolve(staticDir, "version.json");

// Skip the rewrite when the build identity (commit + dirty flag) is
// unchanged: rebuilding the same tree must not churn the file's mtime,
// or every rebuild (e.g. the runtime probe) would invalidate screenshot
// evidence taken from the previous identical build. `builtAt` therefore
// records when this identity was first stamped.
let currentSha;
try {
	currentSha = existsSync(target) ? JSON.parse(readFileSync(target, "utf8")).sha : undefined;
} catch {
	currentSha = undefined;
}
if (currentSha !== identity) {
	const payload = { sha: identity, builtAt: new Date().toISOString() };
	writeFileSync(target, `${JSON.stringify(payload, null, 2)}\n`);
}
