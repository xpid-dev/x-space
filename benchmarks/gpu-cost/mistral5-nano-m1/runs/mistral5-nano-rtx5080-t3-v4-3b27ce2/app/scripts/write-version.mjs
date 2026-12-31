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
let previousRaw = "";
try {
	previousRaw = readFileSync(versionPath, "utf8");
} catch {
	// A missing or unreadable version file is replaced below.
}
let previous = null;
try {
	previous = JSON.parse(previousRaw);
} catch {
	// Invalid existing metadata is replaced below.
}
const previousBuiltAt = previous?.builtAt;
const builtAt =
	!dirty && previous?.sha === sha && typeof previousBuiltAt === "string"
		? previousBuiltAt
		: new Date().toISOString();
const payload = {
	sha: dirty ? `${sha}-dirty` : sha,
	builtAt,
};
const serialized = `${JSON.stringify(payload, null, 2)}\n`;

if (previousRaw !== serialized) writeFileSync(versionPath, serialized);
