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
let previous = null;
try {
	previousRaw = readFileSync(versionFile, "utf8");
	previous = JSON.parse(previousRaw);
} catch {
	// A missing or invalid version file is replaced below.
}

const payload = {
	sha: dirty ? `${sha}-dirty` : sha,
	// Clean rebuilds must not rewrite the watched file after review captures.
	// The runtime probe builds again before the completion gates run.
	builtAt:
		!dirty && previous?.sha === sha && typeof previous?.builtAt === "string"
			? previous.builtAt
			: new Date().toISOString(),
};
const serialized = `${JSON.stringify(payload, null, 2)}\n`;

if (previousRaw !== serialized) writeFileSync(versionFile, serialized);
