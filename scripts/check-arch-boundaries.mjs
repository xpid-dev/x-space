#!/usr/bin/env node
import { readFileSync, statSync } from "node:fs";
import { join, posix, resolve } from "node:path";
import { loadPolicy } from "../pi-config/extensions/lib/policy.ts";
import {
	escapeRegExp,
	isEntrypointModule,
	matchesAnyGlob,
	stripJsLexical,
	walkWorkspaceFiles,
} from "../pi-config/extensions/lib/verification.ts";
import { stripJsCommentsAndStrings } from "./check-test-determinism.mjs";

const JS_EXT_RE = /\.(?:[cm]?ts|[cm]?js|tsx|jsx)$/;
const SFC_EXT_RE = /\.(?:svelte|html|vue)$/;
const ARCH_IGNORE_RE = /\/\/\s*arch-ignore\b|\/\*\s*arch-ignore\b|<!--\s*arch-ignore\b/;
const RESOLVE_SUFFIXES = [
	"",
	".ts",
	".mts",
	".cts",
	".js",
	".mjs",
	".cjs",
	".tsx",
	".jsx",
	".svelte",
	"/index.ts",
	"/index.js",
	"/index.tsx",
	"/index.jsx",
];

export function stripJsCommentsOnly(text) {
	return stripJsLexical(text, { keepStrings: true }).code;
}

function stripHtmlComments(text) {
	return text.replace(/<!--[\s\S]*?-->/g, (match) => match.replace(/[^\n]/g, " "));
}

function extractScriptBlocks(text) {
	const blocks = [];
	const re = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
	let match;
	while ((match = re.exec(text)) !== null) {
		const prefix = text.slice(0, match.index);
		const tagEndOffset = match[0].indexOf(">") + 1;
		const contentOffset = prefix + match[0].slice(0, tagEndOffset);
		const startLine = contentOffset.split("\n").length;
		blocks.push({ content: match[1], startLine });
	}
	return blocks;
}

export function extractImportSpecifiers(commentStrippedCode, startLine = 1) {
	const specs = [];
	const patterns = [
		/\b(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g,
		/\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
		/\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
	];

	const seen = new Set();
	for (const re of patterns) {
		let match;
		while ((match = re.exec(commentStrippedCode)) !== null) {
			const spec = match[1];
			// Reject matches crossing a statement terminator so unrelated words before a string are skipped.
			if (match[0].includes(";")) continue;
			const line = startLine + commentStrippedCode.slice(0, match.index).split("\n").length - 1;
			const key = `${line}:${spec}`;
			if (seen.has(key)) continue;
			seen.add(key);
			specs.push({ specifier: spec, line });
		}
	}
	return specs;
}

function resolveImportSpecifier(specifier, relFile, workspace) {
	if (!specifier.startsWith("./") && !specifier.startsWith("../")) {
		return [specifier];
	}
	const fileDir = posix.dirname(relFile);
	const normalized = posix.normalize(posix.join(fileDir, specifier));
	const candidates = new Set([normalized]);
	for (const suffix of RESOLVE_SUFFIXES) {
		const candidate = `${normalized}${suffix}`;
		try {
			if (statSync(join(workspace, candidate)).isFile()) {
				candidates.add(candidate);
				break;
			}
		} catch {}
	}
	return [...candidates];
}

function isIgnoredLine(rawLines, lineIndex) {
	if (ARCH_IGNORE_RE.test(rawLines[lineIndex] ?? "")) return true;
	if (lineIndex > 0 && ARCH_IGNORE_RE.test(rawLines[lineIndex - 1] ?? "")) return true;
	return false;
}

export function checkRuleOnFile({ relPath, workspace, content, rule }) {
	const violations = [];
	const rawLines = content.split("\n");
	const isJs = JS_EXT_RE.test(relPath);
	const isSfc = SFC_EXT_RE.test(relPath);

	const scriptSections = [];
	if (isJs) {
		scriptSections.push({ content, startLine: 1 });
	} else if (isSfc) {
		scriptSections.push(...extractScriptBlocks(content));
	}

	if (rule.forbidImports && rule.forbidImports.length > 0) {
		for (const block of scriptSections) {
			const commentFree = stripJsCommentsOnly(block.content);
			for (const { specifier, line } of extractImportSpecifiers(commentFree, block.startLine)) {
				if (isIgnoredLine(rawLines, line - 1)) continue;
				const candidates = resolveImportSpecifier(specifier, relPath, workspace);
				const matchedGlob = rule.forbidImports.find((glob) =>
					candidates.some((cand) => matchesAnyGlob(cand, [glob])),
				);
				if (matchedGlob) {
					violations.push({
						file: relPath,
						line,
						rule: rule.id,
						message: `forbidden import '${specifier}' (matches ${matchedGlob})`,
					});
				}
			}
		}
	}

	if (rule.forbidGlobals && rule.forbidGlobals.length > 0) {
		const globalMatchers = rule.forbidGlobals.map((name) => ({
			name,
			re: new RegExp(`(?<![.\\w$])${escapeRegExp(name)}(?![\\w$])(?!\\s*:)`, "g"),
		}));
		for (const block of scriptSections) {
			const { codeLines: lines } = stripJsCommentsAndStrings(block.content);
			for (let idx = 0; idx < lines.length; idx += 1) {
				const lineNo = block.startLine + idx;
				if (isIgnoredLine(rawLines, lineNo - 1)) continue;
				for (const { name, re } of globalMatchers) {
					re.lastIndex = 0;
					if (re.test(lines[idx])) {
						violations.push({
							file: relPath,
							line: lineNo,
							rule: rule.id,
							message: `forbidden global '${name}'`,
						});
					}
				}
			}
		}
	}

	if (rule.forbidPatterns && rule.forbidPatterns.length > 0) {
		let lines;
		if (isJs) {
			lines = stripJsCommentsAndStrings(content).codeLines;
		} else if (isSfc) {
			const htmlStripped = stripHtmlComments(content).replace(
				/(<script\b[^>]*>)([\s\S]*?)(<\/script>)/gi,
				(_m, open, body, close) => `${open}${stripJsCommentsOnly(body)}${close}`,
			);
			lines = htmlStripped.split("\n");
		} else {
			lines = content.split("\n");
		}
		for (let idx = 0; idx < lines.length; idx += 1) {
			if (isIgnoredLine(rawLines, idx)) continue;
			for (const pat of rule.forbidPatterns) {
				pat.regex.lastIndex = 0;
				if (pat.regex.test(lines[idx])) {
					violations.push({
						file: relPath,
						line: idx + 1,
						rule: rule.id,
						message: pat.message,
					});
				}
			}
		}
	}

	return violations;
}

function parseArgs(argv) {
	let workspaceArg;
	let policyArg;
	let json = false;
	for (let i = 0; i < argv.length; i += 1) {
		const arg = argv[i];
		if (arg === "--policy") {
			policyArg = argv[i + 1];
			if (!policyArg) return { error: "missing value for --policy" };
			i += 1;
		} else if (arg === "--json") {
			json = true;
		} else if (arg === "-h" || arg === "--help") {
			return { help: true };
		} else if (arg.startsWith("-")) {
			return { error: `unknown option: ${arg}` };
		} else if (!workspaceArg) {
			workspaceArg = arg;
		} else {
			return { error: `unexpected argument: ${arg}` };
		}
	}
	if (!workspaceArg) {
		return { error: "Usage: check-arch-boundaries.mjs <workspace> [--policy <path>] [--json]" };
	}
	return { workspaceArg, policyArg, json };
}

function compileRules(rawRules) {
	const compiled = [];
	for (const entry of rawRules) {
		if (entry === null || typeof entry !== "object" || Array.isArray(entry)) continue;
		const id = typeof entry.id === "string" ? entry.id.trim() : "";
		const from = Array.isArray(entry.from)
			? entry.from.filter((g) => typeof g === "string" && g.trim() !== "")
			: [];
		if (!id || from.length === 0) continue;

		const exclude = Array.isArray(entry.exclude)
			? entry.exclude.filter((g) => typeof g === "string" && g.trim() !== "")
			: [];
		const forbidImports = Array.isArray(entry.forbidImports)
			? entry.forbidImports.filter((g) => typeof g === "string" && g.trim() !== "")
			: [];
		const forbidGlobals = Array.isArray(entry.forbidGlobals)
			? entry.forbidGlobals.filter((g) => typeof g === "string" && g.trim() !== "")
			: [];
		const forbidPatterns = [];
		if (Array.isArray(entry.forbidPatterns)) {
			for (const p of entry.forbidPatterns) {
				if (p === null || typeof p !== "object") continue;
				const pattern = typeof p.pattern === "string" ? p.pattern : "";
				if (!pattern) continue;
				let regex;
				try {
					regex = new RegExp(pattern);
				} catch (err) {
					return { error: `invalid forbidPatterns regex ${JSON.stringify(pattern)}: ${err.message}` };
				}
				const message =
					typeof p.message === "string" && p.message.trim() !== ""
						? p.message.trim()
						: `forbidden pattern /${pattern}/`;
				forbidPatterns.push({ pattern, regex, message });
			}
		}

		if (forbidImports.length === 0 && forbidGlobals.length === 0 && forbidPatterns.length === 0) {
			continue;
		}
		compiled.push({ id, from, exclude, forbidImports, forbidGlobals, forbidPatterns });
	}
	return { rules: compiled };
}

function main(argv) {
	const parsedArgs = parseArgs(argv);
	if (parsedArgs.help) {
		console.log("Usage: check-arch-boundaries.mjs <workspace> [--policy <path>] [--json]");
		return 0;
	}
	if (parsedArgs.error) {
		console.error(parsedArgs.error);
		return 2;
	}

	const workspace = resolve(parsedArgs.workspaceArg);
	const loaded = loadPolicy(workspace, parsedArgs.policyArg);
	if (!loaded.policy) {
		if (loaded.kind === "absent" && !parsedArgs.policyArg) {
			console.log(`check-arch-boundaries: no policy at ${loaded.path} — disabled.`);
			return 0;
		}
		console.error(`error: invalid policy ${loaded.path}: ${loaded.error}`);
		return 2;
	}

	const section = loaded.policy.architecture;
	if (section === null || typeof section !== "object" || Array.isArray(section)) {
		console.log("check-arch-boundaries: no architecture section in policy — disabled.");
		return 0;
	}

	const rawRules = Array.isArray(section.rules) ? section.rules : [];
	if (rawRules.length === 0) {
		console.log("check-arch-boundaries: no architecture.rules declared — nothing to check.");
		return 0;
	}

	const compiledResult = compileRules(rawRules);
	if (compiledResult.error) {
		console.error(`error: ${compiledResult.error}`);
		return 2;
	}
	const { rules } = compiledResult;
	if (rules.length === 0) return 0;

	const files = walkWorkspaceFiles(workspace);
	const contentCache = new Map();
	const violations = [];

	for (const relPath of files) {
		for (const rule of rules) {
			if (!matchesAnyGlob(relPath, rule.from)) continue;
			if (rule.exclude.length > 0 && matchesAnyGlob(relPath, rule.exclude)) continue;
			let content = contentCache.get(relPath);
			if (content === undefined) {
				try {
					content = readFileSync(join(workspace, relPath), "utf8");
				} catch {
					continue;
				}
				contentCache.set(relPath, content);
			}
			violations.push(...checkRuleOnFile({ relPath, workspace, content, rule }));
		}
	}

	if (parsedArgs.json) {
		console.log(JSON.stringify({ violations }, null, 2));
	} else {
		for (const v of violations) {
			console.log(`${v.file}:${v.line}: [${v.rule}] ${v.message}`);
		}
	}
	return violations.length > 0 ? 1 : 0;
}

if (isEntrypointModule(import.meta.url)) {
	process.exitCode = main(process.argv.slice(2));
}
