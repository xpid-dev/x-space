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

const target = resolve(staticDir, "version.json");

// Only rewrite when the stamped commit actually changes. Rewriting on every
// build (e.g. a rebuild after screenshots were captured) bumps the file's
// mtime and makes fresh review evidence look stale, for no information gain:
// the dirty flag is not worth churning the stamp. Compare base SHAs so a
// dirty-tree stamp and a clean-tree stamp for the same commit are equivalent.
try {
	const existing = JSON.parse(readFileSync(target, "utf8"));
	if (String(existing.sha ?? "").replace(/-dirty$/, "") === sha) {
		process.exit(0);
	}
} catch {
	// Missing or unparsable stamp: fall through and write a fresh one.
}

const payload = {
	sha: dirty ? `${sha}-dirty` : sha,
	builtAt: new Date().toISOString(),
};

writeFileSync(target, `${JSON.stringify(payload, null, 2)}\n`);
