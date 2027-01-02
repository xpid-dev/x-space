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

// Write-on-change: rebuilding the same commit must not churn the stamp's
// mtime (downstream freshness gates compare it against build evidence).
// Only the stamped sha is compared; a dirty/clean flip for the same commit
// is not worth a rewrite either.
const stampPath = resolve(staticDir, "version.json");
const baseSha = (value) => String(value ?? "").replace(/-dirty$/, "");
try {
	if (
		existsSync(stampPath) &&
		baseSha(JSON.parse(readFileSync(stampPath, "utf8")).sha) === baseSha(sha)
	) {
		process.exit(0);
	}
} catch {
	// Unreadable/corrupt stamp: fall through and rewrite it.
}
writeFileSync(stampPath, `${JSON.stringify(payload, null, 2)}\n`);
