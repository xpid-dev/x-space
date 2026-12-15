#!/usr/bin/env node
// Build every completed benchmark run into a static "play gallery" for GitHub Pages.
//
// For each runs/<id>/app (a SvelteKit 5 SPA with @sveltejs/adapter-static):
//   1. npm ci (package-lock.json) inside runs/<id>/app
//   2. BASE_PATH=<GALLERY_BASE_PATH>/runs/<id> npm run build
//   3. Copy build/ into <out>/runs/<id>/ and the eval screenshot for the gallery card
// Then generate <out>/index.html: a ground-control landing page — instrument
// status strip (scoped to the current bench version), observation deck
// featuring the latest flight, and a flight log grouped by bench version:
// current first, older versions kept below as historical blocks. Every run
// card shows model, gates, milestone flight profile, telemetry, and a Play
// link into the built game. Rollups are per version — metrics are never
// compared across bench versions.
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
//   --shots-only    Refresh each run's gallery screenshot in the output dir
//                   (content-aware pick) without rebuilding the games
//   --strict        Exit non-zero if any run fails to build (default: lenient —
//                   failed runs get a "build failed" badge so one broken model
//                   cannot block the whole gallery; only an empty gallery fails)

import { spawnSync } from "node:child_process";
import { inflateSync } from "node:zlib";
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
const FONT_DIR = join(REPO_ROOT, "scripts", "gallery", "fonts");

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
	return fmtDur((end - start) / 1000);
}

function fmtDur(seconds) {
	if (!Number.isFinite(seconds) || seconds < 0) return "—";
	const m = Math.round(seconds / 60);
	const h = Math.floor(m / 60);
	return h > 0 ? `${h}h ${String(m % 60).padStart(2, "0")}m` : `${m}m`;
}

function fmtInt(n) {
	return Number.isFinite(n) ? n.toLocaleString("en-US") : "—";
}

// Deterministic frame choice: decode the PNG (8-bit, non-interlaced, RGB/RGBA)
// with plain zlib and score by ink coverage — the share of sampled pixels
// brighter than near-black — so a dark setup screen or a blank capture can
// never become a run's face in the gallery.
function pngInkScore(path) {
	try {
		const buf = readFileSync(path);
		if (buf.length < 33 || buf.readUInt32BE(0) !== 0x89504e47) return null;
		let pos = 8;
		let width = 0;
		let height = 0;
		let bitDepth = 0;
		let colorType = 0;
		let interlace = 0;
		const idat = [];
		while (pos + 8 <= buf.length) {
			const len = buf.readUInt32BE(pos);
			const type = buf.toString("ascii", pos + 4, pos + 8);
			const data = buf.subarray(pos + 8, pos + 8 + len);
			if (type === "IHDR") {
				width = data.readUInt32BE(0);
				height = data.readUInt32BE(4);
				bitDepth = data[8];
				colorType = data[9];
				interlace = data[12];
			} else if (type === "IDAT") {
				idat.push(data);
			} else if (type === "IEND") {
				break;
			}
			pos += 12 + len;
		}
		if (bitDepth !== 8 || interlace !== 0 || (colorType !== 2 && colorType !== 6)) return null;
		if (!width || !height) return null;
		const channels = colorType === 6 ? 4 : 3;
		const raw = inflateSync(Buffer.concat(idat));
		const stride = width * channels;
		if (raw.length < stride * height) return null;

		const out = Buffer.alloc(stride * height);
		let rp = 0;
		for (let y = 0; y < height; y++) {
			const filter = raw[rp++];
			const row = y * stride;
			const prev = row - stride;
			for (let x = 0; x < stride; x++) {
				const cur = raw[rp + x];
				const a = x >= channels ? out[row + x - channels] : 0;
				const b = y > 0 ? out[prev + x] : 0;
				const c = x >= channels && y > 0 ? out[prev + x - channels] : 0;
				let v;
				switch (filter) {
					case 1:
						v = cur + a;
						break;
					case 2:
						v = cur + b;
						break;
					case 3:
						v = cur + ((a + b) >> 1);
						break;
					case 4: {
						const p = a + b - c;
						const pa = Math.abs(p - a);
						const pb = Math.abs(p - b);
						const pc = Math.abs(p - c);
						v = cur + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
						break;
					}
					default:
						v = cur;
				}
				out[row + x] = v & 0xff;
			}
			rp += stride;
		}

		let ink = 0;
		let sum = 0;
		let n = 0;
		const stepX = Math.max(1, Math.floor(width / 96));
		const stepY = Math.max(1, Math.floor(height / 60));
		for (let y = 0; y < height; y += stepY) {
			for (let x = 0; x < width; x += stepX) {
				const i = y * stride + x * channels;
				const lum = 0.2126 * out[i] + 0.7152 * out[i + 1] + 0.0722 * out[i + 2];
				if (lum > 28) ink++;
				sum += lum;
				n++;
			}
		}
		return { coverage: ink / n, mean: sum / n / 255 };
	} catch {
		return null;
	}
}

function chooseScreenshot(runDir) {
	const shots = join(runDir, "eval", "screenshots");
	let files;
	try {
		files = readdirSync(shots);
	} catch {
		return null;
	}
	const pick = (names) => {
		let best = null;
		for (const name of names) {
			if (!files.includes(name)) continue;
			const score = pngInkScore(join(shots, name));
			if (!score) continue;
			const value = score.coverage + score.mean * 0.5;
			if (!best || value > best.value) best = { name, value };
		}
		return best ? join(shots, best.name) : null;
	};
	return (
		pick(["03-board-desktop.png", "01-initial-desktop.png", "02-active-desktop.png"]) ??
		pick(files.filter((f) => f.endsWith("-desktop.png"))) ??
		pick(["03-board-tablet.png", "01-initial-tablet.png", "02-active-tablet.png"]) ??
		pick(files.filter((f) => f.endsWith(".png")))
	);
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

	const shot = chooseScreenshot(join(RUNS_DIR, name));
	if (shot) cpSync(shot, join(target, "screenshot.png"));
}

// ---- landing page ---------------------------------------------------------------

const GATES = ["check", "lint", "test", "build", "e2e"];
const MILESTONES = ["m1", "m2", "m3", "m4", "m5"];

// Stroke-consistent inline icons (24x24, currentColor); no glyph substitutes.
function icon(name) {
	return `<svg class="ic" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}

const SPRITE = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
<symbol id="i-orbit" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="12" cy="12" r="2" fill="currentColor"/><circle cx="18.9" cy="8" r="1.7" fill="currentColor"/></symbol>
<symbol id="i-check" viewBox="0 0 24 24"><path d="M4.5 12.5l5 5L19.5 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></symbol>
<symbol id="i-cross" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></symbol>
<symbol id="i-dash" viewBox="0 0 24 24"><path d="M5 12h14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></symbol>
<symbol id="i-play" viewBox="0 0 24 24"><path d="M8 5.4v13.2L18.8 12z" fill="currentColor"/></symbol>
<symbol id="i-arrow" viewBox="0 0 24 24"><path d="M4 12h15M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></symbol>
</defs></svg>`;

function runData(name) {
	const runDir = join(RUNS_DIR, name);
	return {
		meta: readJson(join(runDir, "meta.json")) ?? {},
		summary: readJson(join(runDir, "eval", "summary.json")) ?? {},
	};
}

function gateChips(summary) {
	const codes = summary.exitCodes ?? {};
	return GATES.map((gate) => {
		const code = codes[gate];
		const cls = code === 0 ? "pass" : code === undefined ? "unknown" : "fail";
		const mark = code === 0 ? "check" : code === undefined ? "dash" : "cross";
		return `<li class="gate ${cls}" title="${esc(gate)}: ${esc(code ?? "no data")}">${icon(mark)}${esc(gate)}</li>`;
	}).join("");
}

// Milestone flight profile: five segments, width proportional to wall time.
function profile(meta) {
	const segs = MILESTONES.map((k) => meta.milestones?.[k]);
	if (!segs.some((m) => Number.isFinite(m?.durationSeconds))) return "";
	const durs = segs.map((m) => (Number.isFinite(m?.durationSeconds) ? m.durationSeconds : 0));
	const total = durs.reduce((a, b) => a + b, 0);
	const bars = durs
		.map((d, i) => {
			const share = total > 0 ? d / total : 0.2;
			const grow = Math.max(share, 0.05).toFixed(3);
			const label = d > 0 ? `M${i + 1} · ${fmtDur(d)}` : `M${i + 1} · no data`;
			return `<span class="seg${d > 0 ? "" : " seg-none"}" style="flex-grow:${grow};--i:${i}" title="${esc(label)}"></span>`;
		})
		.join("");
	return `<div class="profile">
  <div class="profile-head"><span class="micro">Milestone profile</span><span class="micro dim">${esc(total > 0 ? `${fmtDur(total)} total` : "")} · M1 → M5</span></div>
  <div class="bars">${bars}</div>
</div>`;
}

function telemetry(summary) {
	const t = summary.telemetryTotals ?? {};
	const c = summary.codeSignals ?? {};
	const cells = [
		["Turns", fmtInt(t.assistantTurns)],
		["Tool calls", fmtInt(t.totalToolCalls)],
		["Source LOC", fmtInt(c.sourceLoc)],
		["Tests", fmtInt((c.unitTestCases ?? 0) + (c.e2eTestCases ?? 0))],
	];
	if (!cells.some(([, v]) => v !== "—")) return "";
	return `<dl class="tele">${cells
		.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`)
		.join("")}</dl>`;
}

function mediaHtml(name, status, model, eager = false) {
	const href = `runs/${esc(name)}/`;
	const alt = `${model} — Space Monopoly, as rendered by the benchmark run`;
	if (status === "built") {
		const shot = existsSync(join(outDir, "runs", name, "screenshot.png"))
			? `<img ${eager ? 'loading="eager" fetchpriority="high"' : 'loading="lazy"'} src="${href}screenshot.png" alt="${esc(alt)}">`
			: `<span class="shot-void">${icon("play")}<span class="micro">Ready to play</span></span>`;
		return `<a class="shot-frame" href="${href}">${shot}</a>`;
	}
	const label = status === "failed" ? "Build failed · see logs" : "Not built yet";
	return `<div class="shot-frame shot-dead" role="img" aria-label="${esc(alt)} (${esc(label)})">${icon("orbit")}<span class="micro">${esc(label)}</span></div>`;
}

// status: "built" | "failed" | "missing" (missing = not built, e.g. --index-only)
function runCard(name, status) {
	const built = status === "built";
	const { meta, summary } = runData(name);
	const model = meta.modelId ?? name;
	const date = (meta.startedAt ?? "").slice(0, 10) || "unknown date";
	const duration = fmtDuration(meta);

	// The bench version is stated by the version-block heading, not per card.
	const metaLine = [name, date, duration].filter(Boolean).join(" · ");
	const actions = built
		? `<a class="play" href="runs/${esc(name)}/">${icon("play")}Play</a>
      <a class="link" href="${esc(repoUrl)}/tree/main/runs/${esc(name)}">Source${icon("arrow")}</a>
      <a class="link" href="${esc(repoUrl)}/tree/main/runs/${esc(name)}/eval">Evidence${icon("arrow")}</a>`
		: `<a class="link" href="${esc(repoUrl)}/tree/main/runs/${esc(name)}/eval/logs">Build logs${icon("arrow")}</a>`;

	return `<article class="card${status === "failed" ? " card-failed" : ""}">
  ${mediaHtml(name, status, model)}
  <div class="card-body">
    <h3>${esc(model)}</h3>
    <p class="run-meta">${esc(metaLine)}</p>
    <ul class="gates">${gateChips(summary)}</ul>
    ${profile(meta)}
    ${telemetry(summary)}
    <div class="actions">${actions}</div>
  </div>
</article>`;
}

// Bench versions sort numerically ("v2" before "v10"); runs without one sort
// after every known version.
function versionKey(version) {
	const m = /^v(\d+)(.*)$/.exec(version ?? "");
	return m ? [0, Number(m[1]), m[2]] : [1, 0, String(version ?? "")];
}

function compareVersions(a, b) {
	const ka = versionKey(a);
	const kb = versionKey(b);
	for (let i = 0; i < 3; i++) {
		if (ka[i] !== kb[i]) return ka[i] < kb[i] ? -1 : 1;
	}
	return 0;
}

// Metrics are never compared across bench versions, so every rollup is scoped
// to a single version's runs.
function versionStats(names) {
	let gatesPass = 0;
	let gatesTotal = 0;
	let msPass = 0;
	let msTotal = 0;
	for (const name of names) {
		const { meta, summary } = runData(name);
		for (const gate of GATES) {
			gatesTotal++;
			if (summary.exitCodes?.[gate] === 0) gatesPass++;
		}
		for (const ms of MILESTONES) {
			msTotal++;
			if (meta.milestones?.[ms]?.piExitCode === 0) msPass++;
		}
	}
	return { runs: names.length, gatesPass, gatesTotal, msPass, msTotal };
}

// Group runs by bench version, newest version first: index 0 is the current
// bench, the rest are historical. Within each group, order follows the input
// (callers pass runs sorted newest-first).
function groupByBench(sortedRuns) {
	const groups = new Map();
	for (const name of sortedRuns) {
		const version = runData(name).meta.benchVersion ?? "unknown";
		if (!groups.has(version)) groups.set(version, []);
		groups.get(version).push(name);
	}
	return [...groups.entries()].sort((a, b) => compareVersions(b[0], a[0]));
}

// Status-strip readouts, scoped to one bench version (the current one).
function stripReadouts(version, names) {
	const s = versionStats(names);
	const ro = (label, value, ok) =>
		`<div class="ro"><dt>${esc(label)}</dt><dd${ok ? ' class="ok"' : ""}>${esc(value)}</dd></div>`;
	return [
		ro("Runs", String(s.runs).padStart(2, "0")),
		ro("Gates", `${s.gatesPass}/${s.gatesTotal}`, s.gatesPass === s.gatesTotal && s.gatesTotal > 0),
		ro("Milestones", `${s.msPass}/${s.msTotal}`, s.msPass === s.msTotal && s.msTotal > 0),
		ro("Bench", version),
	].join("");
}

function observationDeck(sorted, statusMap) {
	const featuredName = sorted.find((n) => statusMap.get(n) === "built") ?? sorted[0] ?? null;
	if (!featuredName) return "";
	const { meta } = runData(featuredName);
	const model = meta.modelId ?? featuredName;
	const date = (meta.startedAt ?? "").slice(0, 10) || "unknown date";
	const duration = fmtDuration(meta);
	const built = statusMap.get(featuredName) === "built";

	const caption = built
		? `<span>${esc(meta.provider ?? "unknown provider")} · ${esc(model)}</span><span>${esc(date)}${duration ? ` · ${esc(duration)}` : ""}</span>`
		: `<span>${esc(date)}</span><span>${esc(built ? "" : "not playable")}</span>`;

	const runBlock = built
		? `<div class="deck-run">
    <h2>${esc(model)}</h2>
    <p class="run-meta">${esc(featuredName)} · bench ${esc(meta.benchVersion ?? "?")} · thinking ${esc(meta.thinkingLevel ?? "—")}</p>
    <ul class="gates">${gateChips(runData(featuredName).summary)}</ul>
    ${profile(meta)}
    <div class="actions">
      <a class="play" href="runs/${esc(featuredName)}/">${icon("play")}Play this run</a>
      <a class="link" href="#flight-log">All runs${icon("arrow")}</a>
    </div>
  </div>`
		: "";

	return `<section class="deck" aria-labelledby="deck-title">
  <div class="deck-media">
    <div class="frame-hud">
      ${mediaHtml(featuredName, statusMap.get(featuredName), model, true)}
      <span class="deck-tag micro">Latest flight</span>
      <div class="deck-caption micro">${caption}</div>
      <i class="sweep" aria-hidden="true"></i>
    </div>
  </div>
  <div class="deck-copy">
    <h1 id="deck-title">Five milestones. One container. A different model each run.</h1>
    <p class="lede">Every run below is the Pi coding agent building Space Monopoly from the same starter shell in a pinned multi-arch container — checkpointed at five milestones, gated by check, lint, test, build and e2e, then compiled into a game you can play in your browser.</p>
    ${runBlock}
  </div>
  <svg class="orbits" viewBox="0 0 600 600" aria-hidden="true"><g class="orbits-spin"><ellipse cx="300" cy="300" rx="272" ry="118"/><ellipse cx="300" cy="300" rx="196" ry="196" stroke-dasharray="3 7"/></g><circle class="sat" cx="300" cy="28" r="4"/></svg>
</section>`;
}

function writeIndex(runs, statusMap) {
	if (existsSync(FONT_DIR)) {
		cpSync(FONT_DIR, join(outDir, "fonts"), { recursive: true });
	}

	const sorted = [...runs].sort((a, b) => {
		const ma = readJson(join(RUNS_DIR, a, "meta.json"))?.startedAt ?? "";
		const mb = readJson(join(RUNS_DIR, b, "meta.json"))?.startedAt ?? "";
		return mb.localeCompare(ma);
	});
	const builtCount = sorted.filter((n) => statusMap.get(n) === "built").length;
	const versions = groupByBench(sorted);
	const [currentVersion, currentRuns] = versions[0] ?? ["—", []];
	const deck = observationDeck(sorted, statusMap);
	const { meta: latestMeta } = sorted.length ? runData(sorted[0]) : { meta: {} };

	// Flight log, grouped by bench version: the newest version is "current",
	// older ones stay on the page as historical blocks.
	const versionBlocks = versions
		.map(([version, names], i) => {
			// Cards sort by model name (run id as tie-break) so the same model
			// holds the same grid slot in every version block.
			const ordered = [...names].sort((x, y) => {
				const mx = runData(x).meta.modelId ?? x;
				const my = runData(y).meta.modelId ?? y;
				return mx.localeCompare(my) || x.localeCompare(y);
			});
			const s = versionStats(names);
			const built = names.filter((n) => statusMap.get(n) === "built").length;
			const tag = i === 0 ? "current" : "historical";
			const title = version === "unknown" ? "Unversioned runs" : `Bench ${esc(version)}`;
			return `<div class="version-block">
  <div class="version-head">
    <h3>${title} <span class="tag tag-${tag}">${tag}</span></h3>
    <span class="micro">${String(built).padStart(2, "0")} playable / ${String(names.length).padStart(2, "0")} runs · gates ${s.gatesPass}/${s.gatesTotal} · milestones ${s.msPass}/${s.msTotal}</span>
  </div>
  <div class="grid">${ordered.map((name) => runCard(name, statusMap.get(name))).join("\n")}</div>
</div>`;
		})
		.join("\n");

	const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="Playable gallery of x-space Space Monopoly benchmark runs — same five milestones, same container, a different model each run.">
<meta name="theme-color" content="#060a13">
<title>x-space — play gallery</title>
<style>
@font-face { font-family: "Chakra Petch"; font-style: normal; font-weight: 400; font-display: swap; src: url("fonts/chakra-petch-400-latin-ext.woff2") format("woff2"); unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF; }
@font-face { font-family: "Chakra Petch"; font-style: normal; font-weight: 400; font-display: swap; src: url("fonts/chakra-petch-400-latin.woff2") format("woff2"); unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD; }
@font-face { font-family: "Chakra Petch"; font-style: normal; font-weight: 600; font-display: swap; src: url("fonts/chakra-petch-600-latin-ext.woff2") format("woff2"); unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF; }
@font-face { font-family: "Chakra Petch"; font-style: normal; font-weight: 600; font-display: swap; src: url("fonts/chakra-petch-600-latin.woff2") format("woff2"); unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD; }
@font-face { font-family: "Chakra Petch"; font-style: normal; font-weight: 700; font-display: swap; src: url("fonts/chakra-petch-700-latin-ext.woff2") format("woff2"); unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF; }
@font-face { font-family: "Chakra Petch"; font-style: normal; font-weight: 700; font-display: swap; src: url("fonts/chakra-petch-700-latin.woff2") format("woff2"); unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD; }
@font-face { font-family: "Spline Sans Mono"; font-style: normal; font-weight: 400 700; font-display: swap; src: url("fonts/spline-sans-mono-latin-ext.woff2") format("woff2"); unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF; }
@font-face { font-family: "Spline Sans Mono"; font-style: normal; font-weight: 400 700; font-display: swap; src: url("fonts/spline-sans-mono-latin.woff2") format("woff2"); unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD; }

:root {
  color-scheme: dark;
  --bg: #060a13;
  --panel: #0a101d;
  --line: #1b2537;
  --line-2: #2a3852;
  --text: #e9eefb;
  --text-2: #9aa7c0;
  --micro: #8493ad;
  --cyan: #4be1ff;
  --mint: #4fe3a5;
  --rose: #ff7d92;
  --violet: #8f7bff;
  --font-ui: "Chakra Petch", system-ui, -apple-system, "Segoe UI", sans-serif;
  --font-mono: "Spline Sans Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace;
}
* { box-sizing: border-box; }
html { scrollbar-color: var(--line-2) var(--bg); }
body {
  margin: 0;
  background: var(--bg);
  color: var(--text);
  font: 400 16px/1.6 var(--font-ui);
  -webkit-font-smoothing: antialiased;
  caret-color: var(--cyan);
}
/* starfield + nebula: the subject's own sky, two quiet layers */
body::before {
  content: ""; position: fixed; inset: 0; z-index: -1; pointer-events: none;
  background-image:
    radial-gradient(rgba(233, 238, 251, 0.5) 1px, transparent 1.4px),
    radial-gradient(rgba(154, 167, 192, 0.3) 1px, transparent 1.5px),
    radial-gradient(rgba(75, 225, 255, 0.3) 1.2px, transparent 1.7px);
  background-size: 260px 260px, 380px 380px, 560px 560px;
  background-position: 0 0, 110px 160px, 240px 70px;
}
body::after {
  content: ""; position: fixed; inset: 0; z-index: -2; pointer-events: none;
  background:
    radial-gradient(56rem 32rem at 84% -8rem, rgba(143, 123, 255, 0.10), transparent 62%),
    radial-gradient(48rem 28rem at 4% 2rem, rgba(75, 225, 255, 0.07), transparent 62%),
    radial-gradient(80rem 50rem at 50% 130rem, rgba(75, 225, 255, 0.05), transparent 62%);
}
::selection { background: rgba(75, 225, 255, 0.9); color: #03121a; }
:focus-visible { outline: 2px solid var(--cyan); outline-offset: 3px; border-radius: 4px; }
.micro {
  font: 500 0.62rem/1.5 var(--font-mono);
  letter-spacing: 0.16em; text-transform: uppercase; color: var(--micro);
}
.dim { color: var(--micro); }
.ic { width: 1em; height: 1em; flex: none; }

/* instrument strip */
.strip {
  display: flex; align-items: center; gap: 14px 26px; flex-wrap: wrap;
  padding: 14px clamp(16px, 4vw, 44px);
  border-bottom: 1px solid var(--line);
  background: rgba(6, 10, 19, 0.82);
}
.wordmark {
  display: inline-flex; align-items: center; gap: 10px;
  color: var(--text); text-decoration: none;
  font-weight: 700; font-size: 0.95rem; letter-spacing: 0.18em;
}
.wordmark .ic { width: 20px; height: 20px; color: var(--cyan); }
.wordmark .micro { letter-spacing: 0.22em; }
.readouts { display: flex; gap: 8px 26px; margin: 0 0 0 auto; flex-wrap: wrap; }
.ro { display: flex; align-items: baseline; gap: 8px; }
.ro dt { font: 500 0.6rem/1.4 var(--font-mono); letter-spacing: 0.16em; text-transform: uppercase; color: var(--micro); }
.ro dd { margin: 0; font: 600 0.8rem/1.4 var(--font-mono); font-variant-numeric: tabular-nums; color: var(--text-2); }
.ro dd.ok { color: var(--mint); }
.strip-link {
  display: inline-flex; align-items: center; gap: 6px;
  font: 500 0.66rem/1 var(--font-mono); letter-spacing: 0.14em; text-transform: uppercase;
  color: var(--text-2); text-decoration: none; padding: 7px 11px;
  border: 1px solid var(--line); border-radius: 6px;
}
.strip-link:hover { color: var(--cyan); border-color: rgba(75, 225, 255, 0.45); }
.strip-link .ic { width: 11px; height: 11px; }

/* observation deck */
.deck {
  position: relative; overflow: clip;
  display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 5fr);
  gap: clamp(22px, 3.4vw, 44px); align-items: center;
  max-width: 1280px; margin: 0 auto;
  padding: clamp(30px, 5vw, 64px) clamp(16px, 4vw, 44px) clamp(34px, 5vw, 60px);
}
.orbits {
  position: absolute; top: -150px; right: -170px; width: 560px; height: 560px;
  z-index: 0; opacity: 0.55; pointer-events: none;
}
.orbits ellipse { fill: none; stroke: rgba(75, 225, 255, 0.16); stroke-width: 1; }
.orbits-spin { transform-origin: 300px 300px; animation: spin 90s linear infinite; }
.orbits .sat { fill: var(--cyan); opacity: 0.7; }
@keyframes spin { to { transform: rotate(360deg); } }

.frame-hud { position: relative; z-index: 1; }
.frame-hud::before {
  content: ""; position: absolute; inset: -9px; pointer-events: none; z-index: 2;
  background:
    linear-gradient(var(--cyan), var(--cyan)) 0 0 / 14px 1px,
    linear-gradient(var(--cyan), var(--cyan)) 0 0 / 1px 14px,
    linear-gradient(var(--cyan), var(--cyan)) 100% 0 / 14px 1px,
    linear-gradient(var(--cyan), var(--cyan)) 100% 0 / 1px 14px,
    linear-gradient(var(--cyan), var(--cyan)) 0 100% / 14px 1px,
    linear-gradient(var(--cyan), var(--cyan)) 0 100% / 1px 14px,
    linear-gradient(var(--cyan), var(--cyan)) 100% 100% / 14px 1px,
    linear-gradient(var(--cyan), var(--cyan)) 100% 100% / 1px 14px;
  background-repeat: no-repeat; opacity: 0.75;
}
.shot-frame {
  position: relative; display: block; overflow: hidden;
  aspect-ratio: 16 / 10; border: 1px solid var(--line-2); border-radius: 10px;
  background: #0a0f1c; text-decoration: none;
  box-shadow: 0 26px 60px -26px rgba(0, 0, 0, 0.85);
}
.shot-frame img { width: 100%; height: 100%; object-fit: cover; object-position: top center; display: block; }
.shot-void {
  position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: 10px;
  color: var(--micro);
}
.shot-void .ic { width: 30px; height: 30px; color: var(--cyan); }
.shot-dead { display: grid; place-content: center; justify-items: center; gap: 12px; color: var(--micro); }
.shot-dead .ic { width: 40px; height: 40px; color: var(--line-2); }
.deck-tag {
  position: absolute; top: 10px; left: 10px; z-index: 3;
  padding: 4px 9px; border-radius: 4px;
  background: rgba(6, 10, 19, 0.78); border: 1px solid rgba(75, 225, 255, 0.4); color: var(--cyan);
}
.deck-caption {
  position: absolute; left: 0; right: 0; bottom: 0; z-index: 3;
  display: flex; justify-content: space-between; gap: 12px;
  padding: 36px 12px 9px;
  background: linear-gradient(transparent, rgba(4, 8, 16, 0.96) 72%);
  color: var(--text-2); letter-spacing: 0.1em; text-transform: none;
}
.sweep {
  position: absolute; left: 0; right: 0; top: 0; height: 2px; z-index: 4; pointer-events: none;
  background: linear-gradient(90deg, transparent, rgba(75, 225, 255, 0.85), transparent);
  box-shadow: 0 0 14px 2px rgba(75, 225, 255, 0.35);
  animation: sweep 2.6s cubic-bezier(0.16, 1, 0.3, 1) 0.4s 1 both;
}
@keyframes sweep {
  from { top: -2%; opacity: 0; }
  10% { opacity: 1; }
  to { top: 102%; opacity: 0; }
}

.deck-copy { position: relative; z-index: 1; min-width: 0; }
.deck-copy h1 {
  margin: 0 0 16px; font-size: clamp(1.85rem, 3.3vw, 2.8rem);
  line-height: 1.1; font-weight: 700; letter-spacing: -0.015em; text-wrap: balance;
}
.lede { margin: 0 0 26px; color: var(--text-2); max-width: 54ch; }
.deck-run {
  display: grid; gap: 14px; justify-items: start;
  border-top: 1px solid var(--line); padding-top: 20px;
}
.deck-run h2 { margin: 0; font-size: 1.3rem; font-weight: 600; letter-spacing: 0.01em; overflow-wrap: anywhere; }

.run-meta {
  margin: 0; font: 400 0.7rem/1.6 var(--font-mono); letter-spacing: 0.04em;
  color: var(--micro); overflow-wrap: anywhere;
}
.gates { list-style: none; display: flex; flex-wrap: wrap; gap: 6px; margin: 0; padding: 0; }
.gate {
  display: inline-flex; align-items: center; gap: 6px;
  font: 500 0.62rem/1 var(--font-mono); letter-spacing: 0.1em; text-transform: uppercase;
  padding: 6px 9px; border-radius: 5px; border: 1px solid var(--line); color: var(--micro);
}
.gate .ic { width: 10px; height: 10px; }
.gate.pass { color: var(--mint); border-color: rgba(79, 227, 165, 0.35); background: rgba(79, 227, 165, 0.07); }
.gate.fail { color: var(--rose); border-color: rgba(255, 125, 146, 0.4); background: rgba(255, 125, 146, 0.08); }

.profile { display: grid; gap: 7px; width: 100%; }
.profile-head { display: flex; justify-content: space-between; gap: 12px; }
.bars { display: flex; gap: 3px; height: 8px; }
.seg {
  min-width: 5px; border-radius: 2px;
  background: linear-gradient(180deg, rgba(75, 225, 255, 0.95), rgba(75, 225, 255, 0.45));
  transform-origin: left center;
  animation: grow 0.7s cubic-bezier(0.16, 1, 0.3, 1) both;
  animation-delay: calc(0.35s + var(--i, 0) * 0.08s);
}
.seg-none { background: var(--line-2); }
@keyframes grow { from { transform: scaleX(0); } }

.tele { display: flex; flex-wrap: wrap; gap: 8px 28px; margin: 0; }
.tele div { display: grid; gap: 1px; }
.tele dt { font: 500 0.58rem/1.4 var(--font-mono); letter-spacing: 0.16em; text-transform: uppercase; color: var(--micro); }
.tele dd { margin: 0; font: 600 0.95rem/1.3 var(--font-mono); font-variant-numeric: tabular-nums; }

.actions { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; }
.play {
  display: inline-flex; align-items: center; gap: 9px;
  background: var(--cyan); color: #03121a;
  font: 700 0.78rem/1 var(--font-ui); letter-spacing: 0.12em; text-transform: uppercase;
  text-decoration: none; padding: 12px 19px; border-radius: 8px;
  box-shadow: 0 12px 30px -12px rgba(75, 225, 255, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.4);
  transition: background 0.2s ease, box-shadow 0.2s ease, transform 0.2s ease;
}
.play .ic { width: 12px; height: 12px; }
.play:hover {
  background: #74ebff; transform: translateY(-1px);
  box-shadow: 0 16px 38px -12px rgba(75, 225, 255, 0.75), inset 0 1px 0 rgba(255, 255, 255, 0.4);
}
.link {
  display: inline-flex; align-items: center; gap: 7px;
  font: 500 0.68rem/1 var(--font-mono); letter-spacing: 0.14em; text-transform: uppercase;
  color: var(--text-2); text-decoration: none; padding-bottom: 3px;
  border-bottom: 1px solid transparent; transition: color 0.2s ease, border-color 0.2s ease;
}
.link .ic { width: 11px; height: 11px; }
.link:hover { color: var(--cyan); border-color: rgba(75, 225, 255, 0.5); }

/* flight log */
.log { max-width: 1280px; margin: 0 auto; padding: 0 clamp(16px, 4vw, 44px) 60px; }
.log-head {
  display: flex; align-items: baseline; gap: 16px; flex-wrap: wrap;
  border-top: 1px solid var(--line); padding-top: 24px; margin-bottom: 22px;
}
.log-head h2 {
  margin: 0; font-size: 1rem; font-weight: 600;
  letter-spacing: 0.2em; text-transform: uppercase;
}
.version-block + .version-block { margin-top: 48px; }
.version-head { display: flex; align-items: baseline; gap: 8px 18px; flex-wrap: wrap; margin-bottom: 18px; }
.version-head h3 {
  margin: 0; display: inline-flex; align-items: center; gap: 10px;
  font-size: 0.88rem; font-weight: 600; letter-spacing: 0.16em; text-transform: uppercase;
}
.tag {
  font: 500 0.56rem/1 var(--font-mono); letter-spacing: 0.16em; text-transform: uppercase;
  padding: 4px 7px; border-radius: 4px;
}
.tag-current { color: var(--cyan); border: 1px solid rgba(75, 225, 255, 0.4); background: rgba(75, 225, 255, 0.07); }
.tag-historical { color: var(--micro); border: 1px solid var(--line); }
.grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px; }
.card {
  display: flex; flex-direction: column; overflow: hidden;
  background: var(--panel); border: 1px solid var(--line); border-radius: 14px;
  transition: border-color 0.25s ease, transform 0.25s ease, box-shadow 0.25s ease;
}
.card:hover {
  border-color: rgba(75, 225, 255, 0.35); transform: translateY(-2px);
  box-shadow: 0 20px 46px -20px rgba(0, 0, 0, 0.9);
}
.card-failed { border-color: rgba(255, 125, 146, 0.3); }
.card .shot-frame { border: 0; border-bottom: 1px solid var(--line); border-radius: 0; box-shadow: none; }
.card .shot-frame img { transition: transform 0.7s cubic-bezier(0.16, 1, 0.3, 1); }
.card:hover .shot-frame img { transform: scale(1.035); }
.card-body { padding: 16px 16px 18px; display: grid; gap: 12px; justify-items: start; flex: 1; align-content: start; }
.card-body h3 { margin: 0; font-size: 1.02rem; font-weight: 600; overflow-wrap: anywhere; }
.card-body .actions { margin-top: auto; padding-top: 4px; }
.empty { color: var(--text-2); }
.empty code { font-family: var(--font-mono); font-size: 0.85em; color: var(--cyan); }

/* colophon */
.colophon {
  max-width: 1280px; margin: 0 auto;
  display: flex; flex-wrap: wrap; gap: 8px 28px; justify-content: space-between; align-items: baseline;
  padding: 20px clamp(16px, 4vw, 44px) 36px;
  border-top: 1px solid var(--line);
  font: 400 0.64rem/1.7 var(--font-mono); letter-spacing: 0.08em; color: var(--micro);
}
.colophon a { color: var(--text-2); text-decoration: none; border-bottom: 1px solid var(--line-2); }
.colophon a:hover { color: var(--cyan); border-color: rgba(75, 225, 255, 0.5); }

@media (max-width: 960px) {
  .deck { grid-template-columns: 1fr; }
  .orbits { display: none; }
}
@media (max-width: 640px) {
  .readouts { gap: 6px 18px; margin-left: 0; }
  .tele { gap: 8px 20px; }
  .grid { grid-template-columns: 1fr; }
}
@media (prefers-reduced-motion: reduce) {
  .sweep { display: none; }
  .seg, .orbits-spin { animation: none; }
  .play, .card, .card .shot-frame img, .link { transition: none; }
  .card:hover, .play:hover { transform: none; }
}
</style>
</head>
<body>
${SPRITE}
<header class="strip">
  <a class="wordmark" href="./">${icon("orbit")}X-SPACE<span class="micro">Ground control</span></a>
  <dl class="readouts">${stripReadouts(currentVersion, currentRuns)}</dl>
  <a class="strip-link" href="${esc(repoUrl)}">Repository${icon("arrow")}</a>
</header>
<main>
${deck || '<p class="empty" style="padding:40px">No runs found. Check a completed run into <code>runs/</code> first.</p>'}
<section class="log" id="flight-log" aria-labelledby="log-title">
  <div class="log-head">
    <h2 id="log-title">Flight log</h2>
    <span class="micro">${String(builtCount).padStart(2, "0")} playable / ${String(sorted.length).padStart(2, "0")} runs · ${versions.length} bench version${versions.length === 1 ? "" : "s"} · by model name</span>
  </div>
  ${versionBlocks}
</section>
</main>
<footer class="colophon">
  <span>Generated ${new Date().toISOString()} · scripts/build-gallery.mjs</span>
  <span>Bench ${esc(latestMeta.benchVersion ?? "?")} · ${esc(latestMeta.image ?? "ghcr.io/xpid-dev/x-space")}</span>
  <span><a href="${esc(repoUrl)}/blob/main/README.md">About the benchmark</a> · <a href="${esc(repoUrl)}/blob/main/eval/RUBRIC.md">Grading rubric</a></span>
</footer>
</body>
</html>
`;
	writeFileSync(join(outDir, "index.html"), html);
}

// ---- main ---------------------------------------------------------------------

const indexOnly = hasFlag("index-only");
const shotsOnly = hasFlag("shots-only");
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
	if (indexOnly || shotsOnly) {
		if (shotsOnly) {
			const shot = chooseScreenshot(join(RUNS_DIR, name));
			if (shot) {
				mkdirSync(join(outDir, "runs", name), { recursive: true });
				cpSync(shot, join(outDir, "runs", name, "screenshot.png"));
				console.log(`✓ ${name}: screenshot.png refreshed`);
			} else {
				console.log(`- ${name}: no screenshots to refresh`);
			}
		}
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