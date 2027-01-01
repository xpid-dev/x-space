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

const target = resolve(staticDir, "version.json");

// Write once: rewriting on every build only bumps this git-ignored
// artifact's mtime, which invalidates freshly captured review
// screenshots whenever anything (e.g. a later probe) rebuilds.
// Vite still copies the existing file into build/ on every build.
if (existsSync(target)) {
	try {
		const existing = JSON.parse(readFileSync(target, "utf8"));
		if (typeof existing?.sha === "string") process.exit(0);
	} catch {
		// Corrupt/unreadable: fall through and regenerate.
	}
}

const payload = {
	sha: dirty ? `${sha}-dirty` : sha,
	builtAt: new Date().toISOString(),
};

writeFileSync(target, `${JSON.stringify(payload, null, 2)}\n`);
