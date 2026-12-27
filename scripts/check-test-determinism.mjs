#!/usr/bin/env node
import { existsSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { loadPolicy } from "../pi-config/extensions/lib/policy.ts";
import {
	isEntrypointModule,
	stripJsLexical,
	walkWorkspaceFiles,
} from "../pi-config/extensions/lib/verification.ts";

const DEFAULT_INCLUDE = ["**/*.test.*", "**/*.spec.*"];

export function stripJsCommentsAndStrings(source) {
	const { codeLines, ignoredLines } = stripJsLexical(source, {
		keepStrings: false,
		ignoreDirective: "determinism-ignore",
	});
	return { codeLines, ignoredLines };
}

function scanFile(workspace, rel, rules, syncHint) {
	let raw;
	try {
		raw = readFileSync(join(workspace, rel), "utf8");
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
				file: rel,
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

	const loaded = loadPolicy(workspace, parsedArgs.policyArg);
	if (!loaded.policy) {
		if (loaded.kind === "absent" && !parsedArgs.policyArg) {
			console.log(`check-test-determinism: no policy at ${loaded.path} — determinism check disabled.`);
			return 0;
		}
		console.error(`error: invalid policy ${loaded.path}: ${loaded.error}`);
		return 2;
	}

	const section = loaded.policy.tests;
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
	for (const rel of walkWorkspaceFiles(workspace, { include: includeGlobs })) {
		violations.push(...scanFile(workspace, rel, rules, syncHint));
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

if (isEntrypointModule(import.meta.url)) {
	process.exitCode = main(process.argv.slice(2));
}
