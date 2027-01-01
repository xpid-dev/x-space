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

// Idempotent: rewriting an identical stamp on every build churns the file's
// mtime and makes screenshot evidence captured from that build look stale
// after any rebuild (e.g. the runtime probe's build). Only write when the
// stamped SHA actually changes.
const target = resolve(staticDir, "version.json");
if (existsSync(target)) {
	try {
		if (JSON.parse(readFileSync(target, "utf8")).sha === payload.sha) process.exit(0);
	} catch {
		// Corrupt/missing stamp: fall through and rewrite it.
	}
}
writeFileSync(target, `${JSON.stringify(payload, null, 2)}\n`);
