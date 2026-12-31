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

const shaLabel = dirty ? `${sha}-dirty` : sha;
const versionPath = resolve(staticDir, "version.json");
let previousContents = "";
try {
	previousContents = readFileSync(versionPath, "utf8");
} catch {
	// Missing or unreadable metadata is regenerated below.
}

let builtAt = new Date().toISOString();
try {
	const previous = JSON.parse(previousContents);
	if (previous?.sha === shaLabel && typeof previous.builtAt === "string" && previous.builtAt) {
		builtAt = previous.builtAt;
	}
} catch {
	// Malformed metadata receives a fresh timestamp below.
}

const payload = { sha: shaLabel, builtAt };
const contents = `${JSON.stringify(payload, null, 2)}\n`;
if (contents !== previousContents) {
	writeFileSync(versionPath, contents);
}
