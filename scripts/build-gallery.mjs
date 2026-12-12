#!/usr/bin/env node
// Build every completed benchmark run into a static "play gallery" for GitHub Pages.
//
// For each runs/<id>/app (a SvelteKit 5 SPA with @sveltejs/adapter-static):
//   1. npm ci (package-lock.json) inside runs/<id>/app
//   2. BASE_PATH=<GALLERY_BASE_PATH>/runs/<id> npm run build
//   3. Copy build/ into <out>/runs/<id>/ and the eval screenshot for the gallery card
// Then generate <out>/index.html: a landing page listing every run (model, date,
// duration, gate chips, screenshot) with a Play link into the built game.
//
// Usage:
//   node scripts/build-gallery.mjs [--only <runId>]... [--index-only] [--strict] [--out <dir>]
//
// Env:
//   GALLERY_BASE_PATH   URL path prefix the site is served under (default "" for
//                       local preview; CI sets "/x-space" for a GitHub Pages project site)
//   GALLERY_REPO_URL    Repository URL used for Source/Evidence links
//                       (default: origin remote of this checkout, else xpid-dev/x-space)
//   GALLERY_OUT         Output directory (default "_site")
//
// Flags:
//   --only <runId>  Build only the named run(s) (repeatable)
//   --index-only    Regenerate index.html from what is already in the output dir
//   --strict        Exit non-zero if any run fails to build (default: lenient —
//                   failed runs get a "build failed" badge so one broken model
//                   cannot block the whole gallery; only an empty gallery fails)

import { spawnSync } from "node:child_process";
import {
	cpSync,
	existsSync,
	mkdirSync,
	readFileSync,
	readdirSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const RUNS_DIR = join(REPO_ROOT, "runs");

// ---- args & env -------------------------------------------------------------

const argv = process.argv.slice(2);
const hasFlag = (name) => argv.includes(`--${name}`);

const onlyRuns = [];
let outFlag = null;
for (let i = 0; i < argv.length; i++) {
	if (argv[i] === "--only" && argv[i + 1]) onlyRuns.push(argv[++i]);
	if (argv[i] === "--out" && argv[i + 1]) outFlag = argv[++i];
}

const outDir = resolve(REPO_ROOT, outFlag ?? process.env.GALLERY_OUT ?? "_site");
const basePath = (process.env.GALLERY_BASE_PATH ?? "").replace(/\/+/g, "/").replace(/\/$/, "");

function defaultRepoUrl() {
	try {
		const remote = spawnSync("git", ["remote", "get-url", "origin"], {
			cwd: REPO_ROOT,
			encoding: "utf8",
		}).stdout?.trim();
		const ssh = remote?.match(/^git@github\.com:(.+?)(?:\.git)?$/);
		const https = remote?.match(/^https:\/\/github\.com\/(.+?)(?:\.git)?$/);
		const slug = ssh?.[1] ?? https?.[1];
		if (slug) return `https://github.com/${slug}`;
	} catch {
		// fall through to default
	}
	return "https://github.com/xpid-dev/x-space";
}
const repoUrl = process.env.GALLERY_REPO_URL ?? defaultRepoUrl();

// ---- helpers ----------------------------------------------------------------

const shell = process.platform === "win32";

function readJson(path) {
	try {
		return JSON.parse(readFileSync(path, "utf8"));
	} catch {
		return null;
	}
}

function esc(value) {
	return String(value).replace(
		/[&<>"']/g,
		(c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
	);
}

function fmtDuration(meta) {
	const start = Date.parse(meta?.startedAt ?? "");
	const end = Date.parse(meta?.completedAt ?? "");
	if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
	const total = Math.round((end - start) / 1000);
	const h = Math.floor(total / 3600);
	const m = Math.round((total % 3600) / 60);
	return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function firstScreenshot(runDir) {
	const shots = join(runDir, "eval", "screenshots");
	try {
		const files = readdirSync(shots);
		for (const preferred of ["01-initial-desktop.png", "01-initial-tablet.png"]) {
			if (files.includes(preferred)) return join(shots, preferred);
		}
		const any = files.find((f) => f.endsWith(".png"));
		return any ? join(shots, any) : null;
	} catch {
		return null;
	}
}

// ---- run discovery ------------------------------------------------------------

function discoverRuns() {
	if (!existsSync(RUNS_DIR)) return [];
	return readdirSync(RUNS_DIR, { withFileTypes: true })
		.filter((d) => d.isDirectory())
		.map((d) => d.name)
		.filter((name) => existsSync(join(RUNS_DIR, name, "app", "package.json")))
		.filter((name) => onlyRuns.length === 0 || onlyRuns.includes(name))
		.sort();
}

// ---- build ---------------------------------------------------------------------

function installDeps(appDir) {
	const hasLock = existsSync(join(appDir, "package-lock.json"));
	const install = hasLock ? ["ci"] : ["install"];
	let res = spawnSync("npm", [...install, "--no-audit", "--no-fund"], {
		cwd: appDir,
		stdio: "inherit",
		shell,
	});
	if (res.status !== 0 && hasLock) {
		console.warn(`  ! npm ci failed for ${appDir}; retrying with npm install`);
		res = spawnSync("npm", ["install", "--no-audit", "--no-fund"], {
			cwd: appDir,
			stdio: "inherit",
			shell,
		});
	}
	return res.status === 0;
}

function buildRun(name) {
	const appDir = join(RUNS_DIR, name, "app");
	if (!installDeps(appDir)) throw new Error("npm install failed");

	const build = spawnSync("npm", ["run", "build"], {
		cwd: appDir,
		stdio: "inherit",
		shell,
		env: { ...process.env, BASE_PATH: `${basePath}/runs/${name}` },
	});
	if (build.status !== 0) throw new Error(`vite build failed (exit ${build.status})`);

	const buildDir = join(appDir, "build");
	if (!existsSync(join(buildDir, "index.html"))) {
		throw new Error("build produced no index.html (adapter-static misconfigured?)");
	}

	const target = join(outDir, "runs", name);
	rmSync(target, { recursive: true, force: true });
	cpSync(buildDir, target, { recursive: true });

	const shot = firstScreenshot(join(RUNS_DIR, name));
	if (shot) cpSync(shot, join(target, "screenshot.png"));
}

// ---- landing page ---------------------------------------------------------------

const GATES = ["check", "lint", "test", "build", "e2e"];

function gateChips(summary) {
	const codes = summary?.exitCodes ?? {};
	return GATES.map((gate) => {
		const code = codes[gate];
		const cls = code === 0 ? "pass" : code === undefined ? "unknown" : "fail";
		const mark = code === 0 ? "✓" : code === undefined ? "?" : "✗";
		return `<span class="chip ${cls}" title="${esc(gate)}: ${esc(code ?? "no data")}">${esc(gate)} ${mark}</span>`;
	}).join("");
}

// status: "built" | "failed" | "missing" (missing = not built, e.g. --index-only)
function runCard(name, status) {
	const built = status === "built";
	const runDir = join(RUNS_DIR, name);
	const meta = readJson(join(runDir, "meta.json")) ?? {};
	const summary = readJson(join(runDir, "eval", "summary.json"));
	const hasScreenshot = existsSync(join(outDir, "runs", name, "screenshot.png"));

	const model = meta.modelId ?? name;
	const date = (meta.startedAt ?? "").slice(0, 10) || "unknown date";
	const duration = fmtDuration(meta);
	const bench = meta.benchVersion ?? "?";

	const media = built
		? hasScreenshot
			? `<a class="shot" href="runs/${esc(name)}/"><img loading="lazy" src="runs/${esc(name)}/screenshot.png" alt="${esc(model)} initial screen"></a>`
			: `<a class="shot shot-empty" href="runs/${esc(name)}/"><span>▶</span></a>`
		: `<div class="shot shot-empty shot-failed"><span>✗</span></div>`;

	const actions = built
		? `<a class="play" href="runs/${esc(name)}/">▶ Play</a>
      <a href="${esc(repoUrl)}/tree/main/runs/${esc(name)}">Source</a>
      <a href="${esc(repoUrl)}/tree/main/runs/${esc(name)}/eval">Evidence</a>`
		: `<a href="${esc(repoUrl)}/tree/main/runs/${esc(name)}/eval/logs">Build logs</a>`;

	const note =
		status === "failed"
			? '<p class="err">Build failed — see logs.</p>'
			: status === "missing"
				? '<p class="err">Not built yet.</p>'
				: "";

	return `<article class="card${built ? "" : " card-failed"}">
  ${media}
  <div class="body">
    <h2>${esc(model)}</h2>
    <p class="sub">${esc(name)} · bench ${esc(bench)} · ${esc(date)}${duration ? ` · ${esc(duration)}` : ""}</p>
    <div class="chips">${gateChips(summary)}</div>
    ${note}
    <div class="actions">${actions}</div>
  </div>
</article>`;
}

function writeIndex(runs, statusMap) {
	const sorted = [...runs].sort((a, b) => {
		const ma = readJson(join(RUNS_DIR, a, "meta.json"))?.startedAt ?? "";
		const mb = readJson(join(RUNS_DIR, b, "meta.json"))?.startedAt ?? "";
		return mb.localeCompare(ma);
	});
	const cards = sorted.map((name) => runCard(name, statusMap.get(name))).join("\n");
	const builtCount = sorted.filter((n) => statusMap.get(n) === "built").length;

	const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>x-space — play gallery</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body {
    margin: 0; background: #0b0e14; color: #e6e9f0;
    font: 16px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif;
  }
  header, main, footer { max-width: 1100px; margin: 0 auto; padding: 0 24px; }
  header { padding-top: 48px; }
  h1 { margin: 0; font-size: 2rem; letter-spacing: -0.02em; }
  h1 span { color: #8b93a7; font-weight: 400; }
  header p { color: #aab2c5; max-width: 60ch; }
  header a, footer a { color: #9d8cff; }
  .count { color: #8b93a7; font-size: 0.9rem; }
  main { padding: 24px; display: grid; gap: 20px; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); }
  .card {
    background: #12161f; border: 1px solid #232a38; border-radius: 12px;
    overflow: hidden; display: flex; flex-direction: column;
  }
  .card-failed { border-color: #4a2530; }
  .shot { display: block; aspect-ratio: 16/10; background: #0e1119; }
  .shot img { width: 100%; height: 100%; object-fit: cover; object-position: top; display: block; }
  .shot-empty { display: flex; align-items: center; justify-content: center; font-size: 2.5rem; color: #3a4152; }
  .shot-failed { color: #6e3040; }
  .body { padding: 16px; display: flex; flex-direction: column; gap: 10px; flex: 1; }
  h2 { margin: 0; font-size: 1.05rem; overflow-wrap: anywhere; }
  .sub { margin: 0; color: #8b93a7; font-size: 0.82rem; font-family: ui-monospace, monospace; overflow-wrap: anywhere; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .chip {
    font: 600 0.72rem/1 ui-monospace, monospace; padding: 4px 8px; border-radius: 999px;
    border: 1px solid #232a38; color: #8b93a7;
  }
  .chip.pass { color: #7ee2a8; border-color: #1d4331; background: #0f2318; }
  .chip.fail { color: #ff8fa3; border-color: #4a2530; background: #251016; }
  .err { color: #ff8fa3; font-size: 0.85rem; margin: 0; }
  .actions { margin-top: auto; display: flex; gap: 12px; align-items: center; padding-top: 6px; }
  .actions a { color: #9d8cff; font-size: 0.9rem; text-decoration: none; }
  .actions a:hover { text-decoration: underline; }
  .actions .play {
    background: #6c4cf1; color: #fff; padding: 8px 16px; border-radius: 8px; font-weight: 600;
  }
  .actions .play:hover { background: #7d60f5; text-decoration: none; }
  footer { padding: 8px 24px 40px; color: #5b6375; font-size: 0.8rem; }
</style>
</head>
<body>
<header>
  <h1>x-space <span>play gallery</span></h1>
  <p>Every completed run of the Space Monopoly benchmark, built and playable in the browser.
  Same starter shell, same five milestones, same container — a different model each time.</p>
  <p class="count">${builtCount}/${sorted.length} runs built · <a href="${esc(repoUrl)}">repository</a> · <a href="${esc(repoUrl)}/blob/main/README.md">about the benchmark</a></p>
</header>
<main>
${cards || '<p>No runs found. Check a completed run into <code>runs/</code> first.</p>'}
</main>
<footer>Generated ${new Date().toISOString()} by scripts/build-gallery.mjs</footer>
</body>
</html>
`;
	writeFileSync(join(outDir, "index.html"), html);
}

// ---- main ---------------------------------------------------------------------

const indexOnly = hasFlag("index-only");
const strict = hasFlag("strict");

const runs = discoverRuns();
if (runs.length === 0) {
	console.error(`No runs found in ${RUNS_DIR}${onlyRuns.length ? ` matching ${onlyRuns.join(", ")}` : ""}`);
	process.exit(1);
}

mkdirSync(outDir, { recursive: true });

const statusMap = new Map();
const failures = [];

for (const name of runs) {
	console.log(`\n=== ${name} ===`);
	if (indexOnly) {
		statusMap.set(
			name,
			existsSync(join(outDir, "runs", name, "index.html")) ? "built" : "missing",
		);
		continue;
	}
	try {
		buildRun(name);
		statusMap.set(name, "built");
		console.log(`✓ ${name} built`);
	} catch (err) {
		statusMap.set(name, "failed");
		failures.push({ name, message: err.message });
		console.error(`✗ ${name}: ${err.message}`);
	}
}

writeIndex(runs, statusMap);
console.log(`\nGallery written to ${outDir}/index.html`);
for (const { name, message } of failures) console.error(`  failed: ${name} — ${message}`);

// Lenient by default: failed runs are badged in the gallery. Fail loudly only
// when asked (--strict) or when nothing built at all (the script itself is suspect).
if (failures.length > 0 && (strict || failures.length === runs.length)) {
	process.exit(1);
}