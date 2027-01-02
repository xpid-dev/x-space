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

const versionFile = resolve(staticDir, "version.json");
let previousRaw = "";
let previousSha;
let previousBuiltAt;
try {
	previousRaw = readFileSync(versionFile, "utf8");
	const parsed = JSON.parse(previousRaw);
	if (typeof parsed === "object" && parsed !== null) {
		previousSha = parsed.sha;
		previousBuiltAt = parsed.builtAt;
	}
} catch {
	// The first build, or an unreadable version file, needs a fresh payload.
}

const nextSha = dirty ? `${sha}-dirty` : sha;
const builtAt =
	!dirty && previousSha === sha && typeof previousBuiltAt === "string"
		? previousBuiltAt
		: new Date().toISOString();
const serialized = `${JSON.stringify({ sha: nextSha, builtAt }, null, 2)}\n`;

// Rebuilding a clean commit must not invalidate screenshot evidence by touching
// this watched file. Dirty and new-commit builds still receive a fresh timestamp.
if (serialized !== previousRaw) writeFileSync(versionFile, serialized);
