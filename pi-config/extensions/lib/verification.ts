/**
 * Shared verification toolkit for the harness extensions: command running,
 * output diffing, glob matching, and check logging.
 *
 * Everything here is project-agnostic. The commands, globs, and limits come
 * from the project-supplied policy file (docs/HARNESS-POLICY.md); this module
 * only knows how to run a command, compare two line-oriented outputs, and
 * match paths against globs. It deliberately imports nothing at runtime from
 * the Pi package so the mechanisms stay testable with plain Node.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

/** Combined stdout+stderr of one command run, plus how it ended. */
export interface CommandRun {
	command: string;
	cwd: string;
	exitCode: number;
	output: string;
	durationMs: number;
	/** True when the runner killed the command for exceeding its timeout. */
	timedOut: boolean;
	/** True when output exceeded maxBuffer and the runner terminated the command. */
	truncated: boolean;
	/** Spawn-level failure (binary missing, etc.), distinct from a nonzero exit. */
	error: string | undefined;
}

/** Cap captured output so a chatty command cannot exhaust extension memory. */
const MAX_OUTPUT_BYTES = 8 * 1024 * 1024;

/**
 * Run a project-supplied command through `bash -lc` and capture its combined
 * output. A nonzero exit is a normal result for check commands (that is how
 * they report findings); only spawn failures and timeouts set `error`/`timedOut`.
 */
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
			timedOut: result.killed === true && !signal?.aborted,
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

/** Split command output into meaningful lines (trimmed, non-empty). */
export function normalizeOutputLines(output: string): string[] {
	return output
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => line.length > 0);
}

export interface OutputDiff {
	/** Lines present now that were not in the baseline, in current order. */
	added: string[];
	/** Lines the baseline had that are no longer present. */
	removed: string[];
}

/**
 * Multiset line diff: how many times each line matters, not where it sits.
 * Check-output lines are matched by content, so reordered or shifted output
 * (common when one error is fixed and the next surfaces) diffs cleanly.
 */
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

function escapeChar(char: string): string {
	return char.replace(REGEXP_SPECIAL, "\\$&");
}

const globCache = new Map<string, RegExp>();

/**
 * Minimal dependency-free glob matcher for policy patterns. Supports `**`
 * (any depth), `*` (within one path segment), `?` (one character), and
 * `{a,b}` alternatives. Patterns are anchored and matched against
 * workspace-relative POSIX paths.
 */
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
				let next = i + 2;
				if (pattern[next] === "/") next += 1;
				out += ".*";
				i = next;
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
					.map((alt) => escapeChar(alt))
					.join("|");
				out += `(?:${alternatives})`;
				i = end + 1;
			}
		} else {
			out += escapeChar(char);
			i += 1;
		}
	}
	const regexp = new RegExp(`^${out}$`);
	globCache.set(glob, regexp);
	return regexp;
}

/** Convert a tool path to a workspace-relative POSIX path for glob matching. */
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

/**
 * Best-effort full-output log for the agent and post-hoc analysis. Returns
 * the path written, or undefined when logging failed (never fatal).
 */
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

/** Truncate one output line for bounded tool-result appending. */
export function clipLine(line: string, maxChars: number): string {
	return line.length > maxChars ? `${line.slice(0, maxChars)}…` : line;
}

/**
 * Keep the last `maxLines` non-empty lines of command output, each clipped to
 * `maxChars`, with an omission marker — bounded tail for gate/metric logs.
 */
export function clipTail(output: string, maxLines: number, maxChars: number): string {
	const lines = output.split("\n").filter((line) => line.trim() !== "");
	const shown = lines.slice(-maxLines);
	const clipped = shown.map((line) => clipLine(line.trim(), maxChars));
	if (lines.length > shown.length) {
		clipped.unshift(`… ${lines.length - shown.length} earlier line(s) omitted`);
	}
	return clipped.join("\n");
}

/**
 * Coalescing + serialization scheduler for harness check runs.
 *
 * The first `schedule` call within the debounce window starts a run; callers
 * that arrive while it is pending join the same result (a burst of edits
 * shares one check run). `enqueue` appends work after everything already
 * scheduled (used for session warm-ups) without coalescing. All runs are
 * serialized, so check commands never overlap.
 *
 * Contract: the functions passed in must not reject — wrap them so a runner
 * bug cannot poison the queue or strand a waiting caller.
 */
export interface CoalescedScheduler<T> {
	schedule(fn: () => Promise<T>): Promise<T>;
	enqueue(fn: () => Promise<T>): Promise<T>;
	/** Drop a scheduled-but-not-yet-started run. */
	cancel(): void;
}

export function createCoalescedScheduler<T>(debounceMs: number): CoalescedScheduler<T> {
	let queue: Promise<unknown> = Promise.resolve();
	let pending:
		| { promise: Promise<T>; resolve: (value: T) => void; timer: ReturnType<typeof setTimeout> }
		| undefined;

	return {
		schedule(fn) {
			if (pending) return pending.promise;
			let resolve!: (value: T) => void;
			const promise = new Promise<T>((resolver) => {
				resolve = resolver;
			});
			const timer = setTimeout(() => {
				const batch = pending;
				pending = undefined;
				if (!batch) return;
				const run = queue.then(async () => {
					batch.resolve(await fn());
				});
				queue = run.then(
					() => undefined,
					() => undefined,
				);
			}, debounceMs);
			pending = { promise, resolve, timer };
			return promise;
		},
		enqueue(fn) {
			const result = queue.then(fn);
			// Keep the queue alive even if a contract-violating fn rejects.
			queue = result.then(
				() => undefined,
				() => undefined,
			);
			return result;
		},
		cancel() {
			if (pending) clearTimeout(pending.timer);
			pending = undefined;
		},
	};
}