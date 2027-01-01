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

// Deterministic payload (no timestamp): rebuilding an unchanged tree must
// not rewrite the file, or its mtime would invalidate fresh screenshots.
const payload = {
	sha: dirty ? `${sha}-dirty` : sha,
};

const target = resolve(staticDir, "version.json");
const contents = `${JSON.stringify(payload, null, 2)}\n`;
if (!existsSync(target) || readFileSync(target, "utf8") !== contents) {
	writeFileSync(target, contents);
}
