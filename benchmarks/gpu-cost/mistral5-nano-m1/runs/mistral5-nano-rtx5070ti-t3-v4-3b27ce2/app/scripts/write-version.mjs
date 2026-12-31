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

const versionPath = resolve(staticDir, "version.json");
/** @type {string | undefined} */
let previousSha;
/** @type {string | undefined} */
let previousBuiltAt;
if (existsSync(versionPath)) {
	try {
		/** @type {unknown} */
		const previous = JSON.parse(readFileSync(versionPath, "utf8"));
		if (
			typeof previous === "object" &&
			previous !== null &&
			"sha" in previous &&
			"builtAt" in previous
		) {
			if (typeof previous.sha === "string") previousSha = previous.sha;
			if (typeof previous.builtAt === "string") previousBuiltAt = previous.builtAt;
		}
	} catch {
		// Invalid metadata is replaced with a fresh build timestamp.
	}
}
const nextSha = dirty ? `${sha}-dirty` : sha;
const builtAt =
	previousSha === nextSha && previousBuiltAt ? previousBuiltAt : new Date().toISOString();
const payload = { sha: nextSha, builtAt };
const serialized = `${JSON.stringify(payload, null, 2)}\n`;
if (!existsSync(versionPath) || readFileSync(versionPath, "utf8") !== serialized) {
	writeFileSync(versionPath, serialized);
}
