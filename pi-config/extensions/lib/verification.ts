import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export const DEFAULT_IGNORE_DIRS = new Set([
	"node_modules",
	".git",
	".harness",
	"dist",
	"build",
	".svelte-kit",
	".next",
	".nuxt",
	".turbo",
	"coverage",
	"playwright-report",
	"test-results",
]);

export interface CommandRun {
	command: string;
	cwd: string;
	exitCode: number;
	output: string;
	durationMs: number;
	timedOut: boolean;
	truncated: boolean;
	error: string | undefined;
}

const MAX_OUTPUT_BYTES = 8 * 1024 * 1024;
const SHA40_RE = /^[0-9a-f]{40}$/;

export async function runCommand(
	pi: Pick<ExtensionAPI, "exec">,
	cwd: string,
	command: string,
	timeoutSeconds: number,
	signal?: AbortSignal,
): Promise<CommandRun> {
	const start = Date.now();
	const base = {
		command,
		cwd,
		output: "",
		durationMs: 0,
		timedOut: false,
		truncated: false,
		error: undefined as string | undefined,
	};
	try {
		const result = await pi.exec("bash", ["-lc", command], {
			cwd,
			timeout: Math.max(1, Math.floor(timeoutSeconds)) * 1000,
			signal,
			maxBuffer: MAX_OUTPUT_BYTES,
		});
		const output = result.stderr ? `${result.stdout}\n${result.stderr}` : result.stdout;
		return {
			...base,
			exitCode: typeof result.code === "number" ? result.code : -1,
			output,
			durationMs: Date.now() - start,
			// pi.exec sets `killed` for timeout, abort, or maxBuffer termination.
			timedOut: result.killed === true && !signal?.aborted && result.truncated !== true,
			truncated: result.truncated === true,
		};
	} catch (err) {
		return {
			...base,
			exitCode: -1,
			durationMs: Date.now() - start,
			error: err instanceof Error ? err.message : String(err),
		};
	}
}

// biome-ignore lint/suspicious/noControlCharactersInRegex: intentional ANSI escape matching
const ANSI_ESCAPE_RE = /\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)|[@-Z\\-_])/g;

export function stripAnsi(text: string): string {
	return text.replace(ANSI_ESCAPE_RE, "");
}

export function normalizeOutputLines(output: string): string[] {
	return stripAnsi(output)
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => line.length > 0);
}

const DIAGNOSTIC_NOISE_PATTERNS: RegExp[] = [
	/^svelte-check found \d+ error/i,
	/^Found \d+ errors?\b/i,
	/^Checked \d+ files? in /i,
	/^(?:Duration|Time|Start at)\s+/i,
	/^(?:Loading svelte-check|Getting Svelte diagnostics)/i,
];

export function filterDiagnosticNoise(lines: string[]): string[] {
	return lines.filter((line) => !DIAGNOSTIC_NOISE_PATTERNS.some((re) => re.test(line)));
}

export interface OutputDiff {
	added: string[];
	removed: string[];
}

export function diffOutputLines(baseline: string[], current: string[]): OutputDiff {
	const remaining = new Map<string, number>();
	for (const line of baseline) remaining.set(line, (remaining.get(line) ?? 0) + 1);
	const added: string[] = [];
	for (const line of current) {
		const count = remaining.get(line) ?? 0;
		if (count > 0) remaining.set(line, count - 1);
		else added.push(line);
	}
	const removed: string[] = [];
	for (const [line, count] of remaining) {
		for (let i = 0; i < count; i++) removed.push(line);
	}
	return { added, removed };
}

const REGEXP_SPECIAL = /[.*+?^${}()|[\]\\]/g;

export function escapeRegExp(source: string): string {
	return source.replace(REGEXP_SPECIAL, "\\$&");
}

const globCache = new Map<string, RegExp>();

export function globToRegExp(glob: string): RegExp {
	const cached = globCache.get(glob);
	if (cached) return cached;
	const pattern = glob.replace(/\/+$/, "");
	let out = "";
	let i = 0;
	while (i < pattern.length) {
		const char = pattern[i];
		if (char === "*") {
			if (pattern[i + 1] === "*") {
				if (pattern[i + 2] === "/") {
					out += "(?:.*/)?";
					i += 3;
					continue;
				}
				out += ".*";
				i += 2;
				continue;
			}
			out += "[^/]*";
			i += 1;
		} else if (char === "?") {
			out += "[^/]";
			i += 1;
		} else if (char === "{") {
			const end = pattern.indexOf("}", i);
			if (end === -1) {
				out += "\\{";
				i += 1;
			} else {
				const alternatives = pattern
					.slice(i + 1, end)
					.split(",")
					.map((alt) => escapeRegExp(alt))
					.join("|");
				out += `(?:${alternatives})`;
				i = end + 1;
			}
		} else {
			out += escapeRegExp(char);
			i += 1;
		}
	}
	const regexp = new RegExp(`^${out}$`);
	globCache.set(glob, regexp);
	return regexp;
}

export function toRelativePosix(filePath: string, cwd: string): string {
	const normalized = filePath.replace(/\\/g, "/");
	const abs = resolve(cwd, normalized);
	const rel = relative(cwd, abs).replace(/\\/g, "/");
	if (rel === "" || rel.startsWith("..")) return abs.replace(/\\/g, "/");
	return rel;
}

export function matchesAnyGlob(relativePosixPath: string, globs: string[]): boolean {
	return globs.some((glob) => globToRegExp(glob).test(relativePosixPath));
}

export interface WalkWorkspaceOptions {
	include?: string[];
	exclude?: string[];
	ignoreDirs?: ReadonlySet<string>;
	sort?: boolean;
}

export function walkWorkspaceFiles(root: string, options: WalkWorkspaceOptions = {}): string[] {
	const include = options.include;
	const exclude = options.exclude;
	const ignoreDirs = options.ignoreDirs ?? DEFAULT_IGNORE_DIRS;
	const files: string[] = [];
	const walk = (dir: string): void => {
		let entries;
		try {
			entries = readdirSync(dir, { withFileTypes: true });
		} catch {
			return;
		}
		for (const entry of entries) {
			if (entry.isDirectory()) {
				if (!ignoreDirs.has(entry.name)) walk(join(dir, entry.name));
			} else if (entry.isFile()) {
				const rel = toRelativePosix(join(dir, entry.name), root);
				if (include && include.length > 0 && !matchesAnyGlob(rel, include)) continue;
				if (exclude && exclude.length > 0 && matchesAnyGlob(rel, exclude)) continue;
				files.push(rel);
			}
		}
	};
	walk(root);
	if (options.sort !== false) files.sort();
	return files;
}

export function snapshotMatchingFiles(
	root: string,
	globs: string[],
	ignoreDirs: ReadonlySet<string> = DEFAULT_IGNORE_DIRS,
): Map<string, string> {
	const snapshot = new Map<string, string>();
	if (globs.length === 0) return snapshot;
	for (const rel of walkWorkspaceFiles(root, { include: globs, ignoreDirs, sort: false })) {
		try {
			const st = statSync(join(root, rel));
			snapshot.set(rel, `${st.mtimeMs}:${st.size}`);
		} catch {}
	}
	return snapshot;
}

export function diffSnapshots(before: Map<string, string>, after: Map<string, string>): string[] {
	const changed: string[] = [];
	for (const [path, sig] of after) {
		if (before.get(path) !== sig) changed.push(path);
	}
	return changed.sort();
}

export function readGitHeadSha(cwd: string): string | undefined {
	try {
		const out = execFileSync("git", ["rev-parse", "HEAD"], {
			cwd,
			encoding: "utf8",
			stdio: ["ignore", "pipe", "ignore"],
		}).trim();
		return SHA40_RE.test(out) ? out : undefined;
	} catch {
		return undefined;
	}
}

export function extractResultText(content: unknown): string {
	if (!Array.isArray(content)) return "";
	return content
		.filter(
			(part): part is { type: string; text: string } =>
				part !== null &&
				typeof part === "object" &&
				(part as Record<string, unknown>).type === "text" &&
				typeof (part as Record<string, unknown>).text === "string",
		)
		.map((part) => part.text)
		.join("\n");
}

export function appendToolResultText<TContent, TStructured = unknown>(
	event: { content: readonly TContent[]; structuredContent?: TStructured },
	text: string,
): {
	content: Array<TContent | { type: "text"; text: string }>;
	structuredContent?: TStructured;
} {
	const content: Array<TContent | { type: "text"; text: string }> = [
		...event.content,
		{ type: "text" as const, text: `\n${text}` },
	];
	return event.structuredContent !== undefined
		? { content, structuredContent: event.structuredContent }
		: { content };
}

export function killProcessGroup(pid: number | undefined, signal: NodeJS.Signals): void {
	if (!pid || pid <= 0) return;
	try {
		process.kill(-pid, signal);
	} catch {
		try {
			process.kill(pid, signal);
		} catch {}
	}
}

export interface RatchetBounds {
	direction?: string;
	initialMax?: number;
	softFloor?: number;
	hardMax?: number;
	hardMin?: number;
}

export function computeRatchetCeiling(
	metric: RatchetBounds,
	baselineValue?: number,
): number | undefined {
	const base =
		typeof baselineValue === "number" && Number.isFinite(baselineValue)
			? baselineValue
			: undefined;
	const initial =
		typeof metric.initialMax === "number" && Number.isFinite(metric.initialMax)
			? metric.initialMax
			: undefined;
	const softFloor =
		typeof metric.softFloor === "number" && Number.isFinite(metric.softFloor)
			? metric.softFloor
			: undefined;
	const hardMax =
		typeof metric.hardMax === "number" && Number.isFinite(metric.hardMax)
			? metric.hardMax
			: undefined;
	const hardMin =
		typeof metric.hardMin === "number" && Number.isFinite(metric.hardMin)
			? metric.hardMin
			: undefined;
	const seed = base ?? initial;
	const isGte = metric.direction === "gte";
	const pick = isGte ? Math.min : Math.max;
	let allowed = seed !== undefined && softFloor !== undefined ? pick(seed, softFloor) : seed;
	if (isGte && hardMin !== undefined) {
		allowed = allowed === undefined ? hardMin : Math.max(allowed, hardMin);
	} else if (!isGte && hardMax !== undefined) {
		allowed = allowed === undefined ? hardMax : Math.min(allowed, hardMax);
	}
	return allowed;
}

export function isEntrypointModule(metaUrl: string): boolean {
	try {
		return realpathSync(process.argv[1]) === fileURLToPath(metaUrl);
	} catch {
		return false;
	}
}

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

export interface StripJsLexicalOptions {
	keepStrings?: boolean;
	ignoreDirective?: string;
}

export interface StripJsLexicalResult {
	code: string;
	codeLines: string[];
	ignoredLines: Set<number>;
}

export function stripJsLexical(
	source: string,
	options: StripJsLexicalOptions = {},
): StripJsLexicalResult {
	const keepStrings = options.keepStrings === true;
	const ignoreDirective = options.ignoreDirective;
	const out: string[] = [];
	const ignoredLines = new Set<number>();
	let line = 1;
	let hasCodeOnLine = false;
	let pendingIgnoreNext = false;
	let prevNonSpaceChar = "";
	let lastIdent = "";

	const templateStack: Array<{ braceDepth: number }> = [];
	let mode: "code" | "string" | "template" | "line_comment" | "block_comment" | "regex" = "code";
	let stringQuote = "";
	let regexInClass = false;
	let commentBuf = "";
	let commentStartLine = 1;
	let commentInline = false;

	const pushCodeChar = (ch: string) => {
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

	const pushKeptChar = (ch: string) => {
		out.push(ch);
		if (ch === "\n") {
			line += 1;
			hasCodeOnLine = false;
		} else if (ch !== " " && ch !== "\t" && ch !== "\r") {
			hasCodeOnLine = true;
		}
	};

	const pushBlankChar = (ch: string) => {
		if (ch === "\n") {
			out.push("\n");
			line += 1;
			hasCodeOnLine = false;
		} else {
			out.push(" ");
		}
	};

	const pushLiteralChar = (ch: string) => {
		if (keepStrings) pushKeptChar(ch);
		else pushBlankChar(ch);
	};

	const recordDirective = () => {
		if (ignoreDirective && commentBuf.includes(ignoreDirective)) {
			if (commentInline) ignoredLines.add(commentStartLine);
			else pendingIgnoreNext = true;
		}
		commentBuf = "";
	};

	const canStartRegex = () =>
		REGEX_PREV_CHARS.has(prevNonSpaceChar) ||
		(lastIdent !== "" && REGEX_PREV_KEYWORDS.has(lastIdent));

	let i = 0;
	while (i < source.length) {
		const ch = source[i];
		const next = source[i + 1];

		if (mode === "line_comment") {
			if (ch === "\n") {
				recordDirective();
				mode = "code";
			} else {
				commentBuf += ch;
			}
			pushBlankChar(ch);
			i += 1;
			continue;
		}

		if (mode === "block_comment") {
			if (ch === "*" && next === "/") {
				recordDirective();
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
				pushLiteralChar(ch);
				if (i + 1 < source.length) {
					pushLiteralChar(source[i + 1]);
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
			pushLiteralChar(ch);
			i += 1;
			continue;
		}

		if (mode === "regex") {
			if (ch === "\\") {
				pushLiteralChar(ch);
				if (i + 1 < source.length) {
					pushLiteralChar(source[i + 1]);
					i += 2;
				} else {
					i += 1;
				}
				continue;
			}
			if (ch === "[") {
				regexInClass = true;
				pushLiteralChar(ch);
				i += 1;
				continue;
			}
			if (ch === "]" && regexInClass) {
				regexInClass = false;
				pushLiteralChar(ch);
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
				mode = "code";
				pushBlankChar(ch);
				i += 1;
				continue;
			}
			pushLiteralChar(ch);
			i += 1;
			continue;
		}

		if (mode === "template") {
			if (ch === "\\") {
				pushLiteralChar(ch);
				if (i + 1 < source.length) {
					pushLiteralChar(source[i + 1]);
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
			pushLiteralChar(ch);
			i += 1;
			continue;
		}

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

	if (mode === "line_comment" && ignoreDirective && commentBuf.includes(ignoreDirective)) {
		if (commentInline) ignoredLines.add(commentStartLine);
	}

	const code = out.join("");
	return { code, codeLines: code.split("\n"), ignoredLines };
}

export function writeCheckLog(
	cwd: string,
	logPath: string,
	run: CommandRun,
): string | undefined {
	try {
		const full = join(cwd, logPath);
		mkdirSync(dirname(full), { recursive: true });
		const header = [
			`# ${run.command} @ ${new Date().toISOString()}`,
			`# exit=${run.exitCode} duration=${(run.durationMs / 1000).toFixed(1)}s` +
				`${run.timedOut ? " TIMED-OUT" : ""}${run.truncated ? " TRUNCATED" : ""}` +
				`${run.error ? ` error=${run.error}` : ""}`,
			"",
		].join("\n");
		const body = run.output.endsWith("\n") || run.output === "" ? run.output : `${run.output}\n`;
		writeFileSync(full, `${header}${body}`, "utf8");
		return full;
	} catch {
		return undefined;
	}
}

export function clipLine(line: string, maxChars: number): string {
	return line.length > maxChars ? `${line.slice(0, maxChars)}…` : line;
}

export function clipTail(output: string, maxLines: number, maxChars: number): string {
	const lines = output.split("\n").filter((line) => line.trim() !== "");
	const shown = lines.slice(-maxLines);
	const clipped = shown.map((line) => clipLine(line.trim(), maxChars));
	if (lines.length > shown.length) {
		clipped.unshift(`… ${lines.length - shown.length} earlier line(s) omitted`);
	}
	return clipped.join("\n");
}

export interface CoalescedScheduler<T> {
	schedule(fn: () => Promise<T>): Promise<T>;
	enqueue(fn: () => Promise<T>): Promise<T>;
	cancel(): void;
}

export interface CoalescedSchedulerOptions {
	deduplicate?: boolean;
}

export function createCoalescedScheduler<T>(
	debounceMs: number,
	cancelledValue?: T,
	options?: CoalescedSchedulerOptions,
): CoalescedScheduler<T> {
	let queue: Promise<unknown> = Promise.resolve();
	let pending:
		| {
				fn: () => Promise<T>;
				resolvers: Array<(value: T) => void>;
				timer: ReturnType<typeof setTimeout>;
		  }
		| undefined;

	function enqueue(fn: () => Promise<T>): Promise<T> {
		const result = queue.then(fn);
		queue = result.then(
			() => undefined,
			() => undefined,
		);
		return result;
	}

	return {
		schedule(fn) {
			if (debounceMs <= 0) return enqueue(fn);
			let resolve!: (value: T) => void;
			const promise = new Promise<T>((resolver) => {
				resolve = resolver;
			});
			if (pending) {
				pending.resolvers.push(resolve);
				return promise;
			}
			const timer = setTimeout(() => {
				const batch = pending;
				pending = undefined;
				if (!batch) return;
				const run = queue.then(async () => {
					const value = await batch.fn();
					const dedup = options?.deduplicate === true && cancelledValue !== undefined;
					const lastIndex = batch.resolvers.length - 1;
					batch.resolvers.forEach((resolver, index) => {
						resolver(dedup && index < lastIndex ? cancelledValue : value);
					});
				});
				queue = run.then(
					() => undefined,
					() => undefined,
				);
			}, debounceMs);
			pending = { fn, resolvers: [resolve], timer };
			return promise;
		},
		enqueue,
		cancel() {
			if (pending) {
				clearTimeout(pending.timer);
				const batch = pending;
				pending = undefined;
				if (cancelledValue !== undefined) {
					for (const resolver of batch.resolvers) resolver(cancelledValue);
				}
			}
		},
	};
}

export function splitShellSegments(command: string): string[] {
	const segments: string[] = [];
	let current = "";
	let quote: "'" | '"' | null = null;
	for (let i = 0; i < command.length; i += 1) {
		const ch = command[i];
		if (quote === "'") {
			current += ch;
			if (ch === "'") quote = null;
			continue;
		}
		if (quote === '"') {
			current += ch;
			if (ch === "\\" && i + 1 < command.length) {
				current += command[i + 1];
				i += 1;
				continue;
			}
			if (ch === '"') quote = null;
			continue;
		}
		if (ch === "\\" && i + 1 < command.length) {
			current += ch + command[i + 1];
			i += 1;
			continue;
		}
		if (ch === "'" || ch === '"') {
			quote = ch;
			current += ch;
			continue;
		}
		if (ch === ";" || ch === "\n") {
			const trimmed = current.trim();
			if (trimmed !== "") segments.push(trimmed);
			current = "";
			continue;
		}
		if ((ch === "&" || ch === "|") && command[i + 1] === ch) {
			const trimmed = current.trim();
			if (trimmed !== "") segments.push(trimmed);
			current = "";
			i += 1;
			continue;
		}
		current += ch;
	}
	const trimmed = current.trim();
	if (trimmed !== "") segments.push(trimmed);
	return segments;
}

export function splitShellPipelineStages(segment: string): string[] {
	const stages: string[] = [];
	let current = "";
	let quote: "'" | '"' | null = null;
	for (let i = 0; i < segment.length; i += 1) {
		const ch = segment[i];
		if (quote === "'") {
			current += ch;
			if (ch === "'") quote = null;
			continue;
		}
		if (quote === '"') {
			current += ch;
			if (ch === "\\" && i + 1 < segment.length) {
				current += segment[i + 1];
				i += 1;
				continue;
			}
			if (ch === '"') quote = null;
			continue;
		}
		if (ch === "\\" && i + 1 < segment.length) {
			current += ch + segment[i + 1];
			i += 1;
			continue;
		}
		if (ch === "'" || ch === '"') {
			quote = ch;
			current += ch;
			continue;
		}
		if (ch === "|" && segment[i - 1] !== "|" && segment[i - 1] !== ">" && segment[i + 1] !== "|") {
			const trimmed = current.trim();
			if (trimmed !== "") stages.push(trimmed);
			current = "";
			if (segment[i + 1] === "&") i += 1;
			continue;
		}
		current += ch;
	}
	const trimmed = current.trim();
	if (trimmed !== "") stages.push(trimmed);
	return stages;
}

export function maskShellQuotedStrings(text: string): string {
	let out = "";
	let quote: "'" | '"' | null = null;
	for (let i = 0; i < text.length; i += 1) {
		const ch = text[i];
		if (quote === "'") {
			if (ch === "'") {
				quote = null;
				out += ch;
			} else {
				out += " ";
			}
			continue;
		}
		if (quote === '"') {
			if (ch === "\\" && i + 1 < text.length) {
				out += "  ";
				i += 1;
				continue;
			}
			if (ch === '"') {
				quote = null;
				out += ch;
			} else {
				out += " ";
			}
			continue;
		}
		if (ch === "\\" && i + 1 < text.length) {
			out += ch + text[i + 1];
			i += 1;
			continue;
		}
		if (ch === "'" || ch === '"') {
			quote = ch;
			out += ch;
			continue;
		}
		out += ch;
	}
	return out;
}
