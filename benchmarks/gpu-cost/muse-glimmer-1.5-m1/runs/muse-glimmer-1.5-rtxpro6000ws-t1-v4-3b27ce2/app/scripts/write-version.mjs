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

// Stamp only the commit, never a wall-clock time: a rebuild at the same
// HEAD must be a no-op so downstream evidence (screenshots) does not go
// stale on every build. Write only when the content actually changes.
const target = resolve(staticDir, "version.json");
const contents = `${JSON.stringify({ sha: dirty ? `${sha}-dirty` : sha }, null, 2)}\n`;
if (!existsSync(target) || readFileSync(target, "utf8") !== contents) {
	writeFileSync(target, contents);
}
