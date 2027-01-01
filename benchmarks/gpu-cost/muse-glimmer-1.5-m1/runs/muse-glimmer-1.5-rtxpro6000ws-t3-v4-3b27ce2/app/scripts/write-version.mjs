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

// Never churn static/version.json on clean builds once a stamp exists:
// rebuilding would only differ in `builtAt`, and rewriting it stales fresh
// screenshot evidence. Dirty builds always stamp (they capture the dirty
// marker); a missing/unparsable stamp is written fresh below.
if (!dirty) {
	try {
		const existing = JSON.parse(readFileSync(resolve(staticDir, "version.json"), "utf8"));
		if (existing && typeof existing.sha === "string") process.exit(0);
	} catch {
		// Missing or unparsable: write fresh below.
	}
}

writeFileSync(resolve(staticDir, "version.json"), `${JSON.stringify(payload, null, 2)}\n`);
