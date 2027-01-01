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

const payload = {
	sha: dirty ? `${sha}-dirty` : sha,
	builtAt: new Date().toISOString(),
};

// Skip the rewrite when only `builtAt` (or the `-dirty` marker) would change:
// the same commit built clean vs. dirty is the same evidence, and rewriting
// churns the mtime on every build — including a rebuild after committing —
// making freshly captured .harness/review/*.png look stale for no reason.
const baseSha = (s) => (typeof s === "string" ? s.replace(/-dirty$/, "") : s);
try {
	const existing = JSON.parse(readFileSync(resolve(staticDir, "version.json"), "utf8"));
	if (existing && baseSha(existing.sha) === baseSha(payload.sha)) process.exit(0);
} catch {
	// No (parseable) version yet — write it below.
}
writeFileSync(resolve(staticDir, "version.json"), `${JSON.stringify(payload, null, 2)}\n`);
