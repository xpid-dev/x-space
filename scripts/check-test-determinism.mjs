#!/usr/bin/env node
/**
 * check-test-determinism.mjs — reject timing-based waits in JS/TS test suites.
 *
 * Generic mechanism, project configuration (docs/HARNESS-POLICY.md, `tests`
 * section). Walks workspace test files while pruning DEFAULT_IGNORE_DIRS
 * (never descending into node_modules or .git), strips JS/TS comments and
 * string literals (while preserving template `${...}` expressions and exact
 * line numbers), honors `determinism-ignore` comment directives, and matches
 * the policy's `tests.forbidden` patterns.
 *
 * Usage:
 *   check-test-determinism.mjs <workspace> [--policy <path>] [--json]
 *
 * Output: one `path:line: message` line per violation (nothing when clean).
 * Exit code: 0 when clean or disabled, 1 on violations, 2 on usage/policy/regex error.
 */
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
	DEFAULT_IGNORE_DIRS,
	matchesAnyGlob,
} from "../pi-config/extensions/lib/verification.ts";

const DEFAULT_INCLUDE = ["**/*.test.*", "**/*.spec.*"];

const REGEX_PREV_KEYWORDS = new Set([
	"return",
	"typeof",
	"void",
	"delete",
	"throw",
	"case",
	"await",
	"yield",
	"in",
	"of",
	"else",
	"new",
]);

const REGEX_PREV_CHARS = new Set([
	"",
	"(",
	"[",
	"{",
	",",
	";",
	":",
	"=",
	"!",
	"?",
	"&",
	"|",
	"^",
	"~",
	"+",
	"-",
	"*",
	"%",
	"<",
	">",
]);

/**
 * Strip JS/TS comments and string literal contents in one pass while keeping
 * exact 1-based line numbers and scanning `${...}` template expressions as code.
 * Comments containing `determinism-ignore` suppress the current line (if inline)
 * or the next non-blank code line (if standalone).
 */
export function stripJsCommentsAndStrings(source) {
	const out = [];
	const ignoredLines = new Set();
	let line = 1;
	let hasCodeOnLine = false;
	let pendingIgnoreNext = false;
	let prevNonSpaceChar = "";
	let lastIdent = "";

	// Stack tracks nested template literal expressions: each entry holds `{ braceDepth }`.
	const templateStack = [];
	let mode = "code"; // "code" | "string" | "template" | "line_comment" | "block_comment" | "regex"
	let stringQuote = "";
	let regexInClass = false;
	let commentBuf = "";
	let commentStartLine = 1;
	let commentInline = false;

	const pushCodeChar = (ch) => {
		out.push(ch);
		if (ch === "\n") {
			line += 1;
			hasCodeOnLine = false;
		} else if (ch !== " " && ch !== "\t" && ch !== "\r") {
			hasCodeOnLine = true;
			if (pendingIgnoreNext) {
				ignoredLines.add(line);
				pendingIgnoreNext = false;
			}
		}
	};

	const pushBlankChar = (ch) => {
		if (ch === "\n") {
			out.push("\n");
			line += 1;
			hasCodeOnLine = false;
		} else {
			out.push(" ");
		}
	};

	const canStartRegex = () => {
		if (REGEX_PREV_CHARS.has(prevNonSpaceChar)) return true;
		if (lastIdent && REGEX_PREV_KEYWORDS.has(lastIdent)) return true;
		return false;
	};

	let i = 0;
	while (i < source.length) {
		const ch = source[i];
		const next = source[i + 1];

		if (mode === "line_comment") {
			if (ch === "\n") {
				if (commentBuf.includes("determinism-ignore")) {
					if (commentInline) ignoredLines.add(commentStartLine);
					else pendingIgnoreNext = true;
				}
				commentBuf = "";
				mode = "code";
				pushBlankChar(ch);
			} else {
				commentBuf += ch;
				pushBlankChar(ch);
			}
			i += 1;
			continue;
		}

		if (mode === "block_comment") {
			if (ch === "*" && next === "/") {
				if (commentBuf.includes("determinism-ignore")) {
					if (commentInline) ignoredLines.add(commentStartLine);
					else pendingIgnoreNext = true;
				}
				commentBuf = "";
				mode = "code";
				pushBlankChar(" ");
				pushBlankChar(" ");
				i += 2;
				continue;
			}
			commentBuf += ch;
			pushBlankChar(ch);
			i += 1;
			continue;
		}

		if (mode === "string") {
			if (ch === "\\") {
				pushBlankChar(" ");
				if (i + 1 < source.length) {
					pushBlankChar(source[i + 1]);
					i += 2;
				} else {
					i += 1;
				}
				continue;
			}
			if (ch === stringQuote) {
				out.push(ch);
				mode = "code";
				prevNonSpaceChar = ch;
				lastIdent = "";
				i += 1;
				continue;
			}
			pushBlankChar(ch);
			i += 1;
			continue;
		}

		if (mode === "regex") {
			if (ch === "\\") {
				pushBlankChar(" ");
				if (i + 1 < source.length) {
					pushBlankChar(source[i + 1]);
					i += 2;
				} else {
					i += 1;
				}
				continue;
			}
			if (ch === "[") {
				regexInClass = true;
				pushBlankChar(ch);
				i += 1;
				continue;
			}
			if (ch === "]" && regexInClass) {
				regexInClass = false;
				pushBlankChar(ch);
				i += 1;
				continue;
			}
			if (ch === "/" && !regexInClass) {
				out.push("/");
				mode = "code";
				prevNonSpaceChar = "/";
				lastIdent = "";
				i += 1;
				continue;
			}
			if (ch === "\n") {
				// Unterminated regex fallback at newline.
				mode = "code";
				pushBlankChar(ch);
				i += 1;
				continue;
			}
			pushBlankChar(ch);
			i += 1;
			continue;
		}

		if (mode === "template") {
			if (ch === "\\") {
				pushBlankChar(" ");
				if (i + 1 < source.length) {
					pushBlankChar(source[i + 1]);
					i += 2;
				} else {
					i += 1;
				}
				continue;
			}
			if (ch === "$" && next === "{") {
				out.push("${");
				hasCodeOnLine = true;
				templateStack.push({ braceDepth: 1 });
				mode = "code";
				prevNonSpaceChar = "{";
				lastIdent = "";
				i += 2;
				continue;
			}
			if (ch === "`") {
				out.push("`");
				mode = "code";
				prevNonSpaceChar = "`";
				lastIdent = "";
				i += 1;
				continue;
			}
			pushBlankChar(ch);
			i += 1;
			continue;
		}

		// mode === "code"
		if (ch === "/" && next === "/") {
			commentBuf = "";
			commentStartLine = line;
			commentInline = hasCodeOnLine;
			mode = "line_comment";
			pushBlankChar(" ");
			pushBlankChar(" ");
			i += 2;
			continue;
		}
		if (ch === "/" && next === "*") {
			commentBuf = "";
			commentStartLine = line;
			commentInline = hasCodeOnLine;
			mode = "block_comment";
			pushBlankChar(" ");
			pushBlankChar(" ");
			i += 2;
			continue;
		}
		if (ch === "'" || ch === '"') {
			stringQuote = ch;
			mode = "string";
			pushCodeChar(ch);
			i += 1;
			continue;
		}
		if (ch === "`") {
			mode = "template";
			pushCodeChar(ch);
			i += 1;
			continue;
		}
		if (ch === "/" && canStartRegex()) {
			regexInClass = false;
			mode = "regex";
			pushCodeChar(ch);
			i += 1;
			continue;
		}

		if (templateStack.length > 0) {
			const top = templateStack[templateStack.length - 1];
			if (ch === "{") {
				top.braceDepth += 1;
			} else if (ch === "}") {
				top.braceDepth -= 1;
				if (top.braceDepth === 0) {
					templateStack.pop();
					out.push("}");
					hasCodeOnLine = true;
					mode = "template";
					i += 1;
					continue;
				}
			}
		}

		pushCodeChar(ch);
		if (/[a-zA-Z0-9_$]/.test(ch)) {
			lastIdent = /[a-zA-Z0-9_$]/.test(prevNonSpaceChar) ? `${lastIdent}${ch}` : ch;
			prevNonSpaceChar = ch;
		} else if (ch !== " " && ch !== "\t" && ch !== "\r" && ch !== "\n") {
			prevNonSpaceChar = ch;
			lastIdent = "";
		}
		i += 1;
	}

	if (mode === "line_comment" && commentBuf.includes("determinism-ignore")) {
		if (commentInline) ignoredLines.add(commentStartLine);
	}

	return {
		codeLines: out.join("").split("\n"),
		ignoredLines,
	};
}

function collectTestFiles(workspace, includeGlobs) {
	const files = [];
	const walk = (dir) => {
		let entries;
		try {
			entries = readdirSync(dir, { withFileTypes: true });
		} catch {
			return;
		}
		entries.sort((a, b) => a.name.localeCompare(b.name));
		for (const entry of entries) {
			if (entry.isDirectory()) {
				if (!DEFAULT_IGNORE_DIRS.has(entry.name)) walk(join(dir, entry.name));
			} else if (entry.isFile()) {
				const full = join(dir, entry.name);
				const rel = relative(workspace, full).replace(/\\/g, "/");
				if (matchesAnyGlob(rel, includeGlobs)) files.push({ full, rel });
			}
		}
	};
	walk(workspace);
	return files;
}

function scanFile(file, rules, syncHint) {
	let raw;
	try {
		raw = readFileSync(file.full, "utf8");
	} catch {
		return [];
	}
	const { codeLines, ignoredLines } = stripJsCommentsAndStrings(raw);
	const violations = [];
	for (let idx = 0; idx < codeLines.length; idx += 1) {
		const lineNo = idx + 1;
		if (ignoredLines.has(lineNo)) continue;
		const codeLine = codeLines[idx];
		if (codeLine.trim() === "") continue;
		for (const rule of rules) {
			rule.regex.lastIndex = 0;
			if (!rule.regex.test(codeLine)) continue;
			const message = syncHint ? `${rule.message}; use ${syncHint} instead` : rule.message;
			violations.push({
				file: file.rel,
				line: lineNo,
				pattern: rule.pattern,
				message,
			});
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
		if (arg === "--json") {
			json = true;
		} else if (arg === "--policy") {
			policyArg = argv[i + 1];
			if (!policyArg) return { error: "missing value for --policy" };
			i += 1;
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
	if (!workspaceArg) return { error: "missing <workspace> argument" };
	return { workspaceArg, policyArg, json };
}

function main(argv) {
	const parsedArgs = parseArgs(argv);
	if (parsedArgs.help) {
		console.log("Usage: check-test-determinism.mjs <workspace> [--policy <path>] [--json]");
		return 0;
	}
	if (parsedArgs.error) {
		console.error(`error: ${parsedArgs.error}`);
		return 2;
	}

	const workspace = resolve(parsedArgs.workspaceArg);
	if (!existsSync(workspace) || !statSync(workspace).isDirectory()) {
		console.error(`error: workspace not found: ${workspace}`);
		return 2;
	}

	const policyPath = parsedArgs.policyArg
		? resolve(parsedArgs.policyArg)
		: join(workspace, "harness-policy.json");

	let policyRaw;
	try {
		policyRaw = readFileSync(policyPath, "utf8");
	} catch (err) {
		if ((err).code === "ENOENT" && !parsedArgs.policyArg) {
			console.log(`check-test-determinism: no policy at ${policyPath} — determinism check disabled.`);
			return 0;
		}
		console.error(`error: cannot read policy ${policyPath}: ${err.message}`);
		return 2;
	}

	let policy;
	try {
		policy = JSON.parse(policyRaw);
	} catch (err) {
		console.error(`error: invalid policy ${policyPath}: ${err.message}`);
		return 2;
	}
	if (policy === null || typeof policy !== "object" || Array.isArray(policy)) {
		console.error(`error: policy ${policyPath} must be a JSON object`);
		return 2;
	}

	const section = policy.tests;
	if (section === null || typeof section !== "object" || Array.isArray(section)) {
		console.log("check-test-determinism: no tests section in policy — determinism check disabled.");
		return 0;
	}

	const forbiddenRaw = Array.isArray(section.forbidden) ? section.forbidden : [];
	const rules = [];
	for (const entry of forbiddenRaw) {
		if (entry === null || typeof entry !== "object") continue;
		const pattern = typeof entry.pattern === "string" ? entry.pattern : "";
		if (!pattern) continue;
		let regex;
		try {
			regex = new RegExp(pattern);
		} catch (err) {
			console.error(`error: invalid forbidden pattern ${JSON.stringify(pattern)}: ${err.message}`);
			return 2;
		}
		const message =
			typeof entry.message === "string" && entry.message.trim() !== ""
				? entry.message
				: "forbidden non-deterministic pattern";
		rules.push({ pattern, regex, message });
	}
	if (rules.length === 0) {
		console.log("check-test-determinism: no tests.forbidden patterns declared — nothing to check.");
		return 0;
	}

	const syncHint =
		typeof section.syncPrimitive === "string" && section.syncPrimitive.trim() !== ""
			? section.syncPrimitive.trim()
			: undefined;

	const includeRaw = Array.isArray(section.include)
		? section.include.filter((g) => typeof g === "string" && g.trim() !== "")
		: [];
	const includeGlobs = includeRaw.length > 0 ? includeRaw : DEFAULT_INCLUDE;

	const violations = [];
	for (const file of collectTestFiles(workspace, includeGlobs)) {
		violations.push(...scanFile(file, rules, syncHint));
	}

	if (parsedArgs.json) {
		console.log(JSON.stringify({ violations }, null, 2));
	} else {
		for (const v of violations) {
			console.log(`${v.file}:${v.line}: ${v.message}`);
		}
	}
	return violations.length > 0 ? 1 : 0;
}

const isEntrypoint = (() => {
	try {
		return realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
	} catch {
		return false;
	}
})();

if (isEntrypoint) {
	process.exitCode = main(process.argv.slice(2));
}
