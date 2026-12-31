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

const versionPath = resolve(staticDir, "version.json");
let previousRaw;
let previous = {};
try {
	previousRaw = readFileSync(versionPath, "utf8");
	const parsed = JSON.parse(previousRaw);
	if (typeof parsed === "object" && parsed !== null) previous = parsed;
} catch {
	// A missing or malformed version file is replaced below.
}

const payload = {
	sha: dirty ? `${sha}-dirty` : sha,
	builtAt: new Date().toISOString(),
};

// Rebuilding an unchanged clean commit must not invalidate screenshot evidence.
if (!dirty && previous.sha === payload.sha && typeof previous.builtAt === "string") {
	payload.builtAt = previous.builtAt;
}

const serialized = `${JSON.stringify(payload, null, 2)}\n`;
if (serialized !== previousRaw) writeFileSync(versionPath, serialized);
