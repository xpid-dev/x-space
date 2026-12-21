/**
 * Verification loop — fast, harness-owned check feedback after edits.
 *
 * Generic mechanism for Node/Bun/TS/JS projects, configured by the
 * `verification`, `tests`, and `architecture` policy sections
 * (docs/HARNESS-POLICY.md).
 * After each successful edit/write:
 * - If the file matches `verification.watch`, runs `verification.command`
 *   (debounced + serialized on `trigger: "edit"`, or once at `turn_end` on
 *   `trigger: "turn_end"`), strips ANSI and volatile summary noise, and
 *   appends ONLY newly introduced diagnostic lines (silent when clean when
 *   `quietWhenClean` is true). When `verification.command` contains `{file}`,
 *   runs it per edited file with `{file}` substituted and reports only on
 *   non-zero exit.
 * - If the file matches `architecture.watch` and `architecture.command` is
 *   configured, runs that boundary check immediately (no extra debounce sleep)
 *   and appends only newly introduced violations (silent when clean).
 * - If the file matches `tests.include` and `tests.command` is configured,
 *   runs `tests.command` immediately (no extra debounce sleep) and appends
 *   only newly introduced determinism violations (silent when clean).
 * - If the file matches `verification.relatedTestInclude` (defaulting to
 *   `tests.include`) and `verification.relatedTestCommand` is configured, runs
 *   that targeted test command with `{file}` substituted and reports only on
 *   failure.
 */
import type { ExtensionAPI, ExtensionContext, TurnEndEvent } from "@earendil-works/pi-coding-agent";
import {
	getBoolean,
	getNumber,
	getSection,
	getString,
	getStringArray,
	loadPolicy,
} from "./lib/policy.ts";
import {
	clipLine,
	clipTail,
	createCoalescedScheduler,
	diffOutputLines,
	filterDiagnosticNoise,
	matchesAnyGlob,
	normalizeOutputLines,
	runCommand,
	toRelativePosix,
	writeCheckLog,
	type CoalescedScheduler,
} from "./lib/verification.ts";

const DEFAULT_TIMEOUT_SECONDS = 300;
const DEFAULT_DEBOUNCE_MS = 150;
const DEFAULT_MAX_NEW = 20;
const DEFAULT_TESTS_TIMEOUT_SECONDS = 60;
const DEFAULT_MAX_VIOLATIONS = 20;
const DEFAULT_TEST_INCLUDE = ["**/*.test.*", "**/*.spec.*"];
const DEFAULT_ARCH_TIMEOUT_SECONDS = 60;
const DEFAULT_ARCH_WATCH = ["src/**"];
const MAX_LINE_CHARS = 240;
const MAX_RELATED_TAIL_LINES = 25;

type VerificationTrigger = "edit" | "turn_end";

interface VerificationConfig {
	command: string;
	timeoutSeconds: number;
	watch: string[] | undefined;
	trigger: VerificationTrigger;
	maxNew: number;
	debounceMs: number;
	quietWhenClean: boolean;
	relatedTestCommand: string | undefined;
	relatedTestInclude: string[] | undefined;
	logPath: string;
}

interface TestsConfig {
	command: string;
	include: string[];
	timeoutSeconds: number;
	maxViolations: number;
	logPath: string;
}

interface ArchitectureConfig {
	command: string;
	watch: string[];
	timeoutSeconds: number;
	maxViolations: number;
	logPath: string;
}

interface LoadedConfig {
	verification: VerificationConfig | undefined;
	tests: TestsConfig | undefined;
	architecture: ArchitectureConfig | undefined;
}

interface Verdict {
	kind: "disabled" | "baseline" | "diff" | "timeout" | "error";
	/** Text appended to the tool result; empty means "say nothing". */
	text: string;
}

function shellQuote(value: string): string {
	return `'${value.replace(/'/g, "'\\''")}'`;
}

export default function (pi: ExtensionAPI) {
	let cached: LoadedConfig | undefined;
	let disabledReason: string | undefined;
	let baseline: string[] | undefined;
	let testsBaseline: string[] | undefined;
	let archBaseline: string[] | undefined;
	let pendingVerification = false;
	let scheduler: CoalescedScheduler<Verdict> | undefined;
	let testsScheduler: CoalescedScheduler<Verdict> | undefined;
	let archScheduler: CoalescedScheduler<Verdict> | undefined;

	function getConfig(cwd: string): LoadedConfig | undefined {
		if (cached) return cached;
		if (disabledReason !== undefined) return undefined;
		const { policy, error, path } = loadPolicy(cwd);
		if (!policy) {
			disabledReason = error ?? "unusable policy";
			return undefined;
		}

		const vSection = getSection(policy, "verification");
		const vCommand = getString(vSection, "command");
		const rawTrigger = getString(vSection, "trigger");
		const trigger: VerificationTrigger = rawTrigger === "turn_end" ? "turn_end" : "edit";
		const verification: VerificationConfig | undefined = vCommand
			? {
					command: vCommand,
					timeoutSeconds: getNumber(vSection, "timeoutSeconds", DEFAULT_TIMEOUT_SECONDS),
					watch: getStringArray(vSection, "watch"),
					trigger,
					maxNew: getNumber(vSection, "maxNewErrors", DEFAULT_MAX_NEW),
					debounceMs: getNumber(vSection, "debounceMs", DEFAULT_DEBOUNCE_MS),
					quietWhenClean: getBoolean(vSection, "quietWhenClean", true),
					relatedTestCommand: getString(vSection, "relatedTestCommand"),
					relatedTestInclude: getStringArray(vSection, "relatedTestInclude"),
					logPath: getString(vSection, "logPath") ?? ".harness/verification.log",
				}
			: undefined;

		const tSection = getSection(policy, "tests");
		const tCommand = getString(tSection, "command");
		const tests: TestsConfig | undefined = tCommand
			? {
					command: tCommand,
					include: getStringArray(tSection, "include") ?? DEFAULT_TEST_INCLUDE,
					timeoutSeconds: getNumber(
						tSection,
						"timeoutSeconds",
						DEFAULT_TESTS_TIMEOUT_SECONDS,
					),
					maxViolations: getNumber(tSection, "maxViolations", DEFAULT_MAX_VIOLATIONS),
					logPath: getString(tSection, "logPath") ?? ".harness/test-determinism.log",
				}
			: undefined;

		const aSection = getSection(policy, "architecture");
		const aCommand = getString(aSection, "command");
		const architecture: ArchitectureConfig | undefined = aCommand
			? {
					command: aCommand,
					watch: getStringArray(aSection, "watch") ?? DEFAULT_ARCH_WATCH,
					timeoutSeconds: getNumber(
						aSection,
						"timeoutSeconds",
						DEFAULT_ARCH_TIMEOUT_SECONDS,
					),
					maxViolations: getNumber(aSection, "maxViolations", DEFAULT_MAX_VIOLATIONS),
					logPath: getString(aSection, "logPath") ?? ".harness/arch-boundaries.log",
				}
			: undefined;

		if (!verification && !tests && !architecture) {
			disabledReason = `no verification.command, tests.command, or architecture.command in ${path}`;
			return undefined;
		}
		cached = { verification, tests, architecture };
		return cached;
	}

	async function runVerificationAndDiff(
		ctx: ExtensionContext,
		config: VerificationConfig,
	): Promise<Verdict> {
		const run = await runCommand(
			pi,
			ctx.cwd,
			config.command,
			config.timeoutSeconds,
			ctx.signal,
		);
		writeCheckLog(ctx.cwd, config.logPath, run);
		if (run.error) {
			return {
				kind: "error",
				text: `[harness verification] \`${config.command}\` could not run: ${run.error}`,
			};
		}
		if (run.timedOut) {
			return {
				kind: "timeout",
				text: `[harness verification] \`${config.command}\` timed out after ${config.timeoutSeconds}s; no verdict this round.`,
			};
		}
		const current = filterDiagnosticNoise(normalizeOutputLines(run.output));
		const seconds = (run.durationMs / 1000).toFixed(1);
		if (baseline === undefined) {
			baseline = current;
			if (config.quietWhenClean && run.exitCode === 0 && current.length === 0) {
				return { kind: "baseline", text: "" };
			}
			return {
				kind: "baseline",
				text:
					`[harness verification] baseline established for \`${config.command}\` ` +
					`(exit ${run.exitCode}, ${current.length} output line(s), ${seconds}s). ` +
					`Later edits report only newly introduced lines. Full output: ${config.logPath}`,
			};
		}
		const { added, removed } = diffOutputLines(baseline, current);
		baseline = current;
		if (added.length === 0) {
			if (removed.length > 0) {
				return {
					kind: "diff",
					text: `[harness verification] \`${config.command}\`: ${removed.length} line(s) resolved (exit ${run.exitCode}, ${seconds}s).`,
				};
			}
			if (config.quietWhenClean && run.exitCode === 0) {
				return { kind: "diff", text: "" };
			}
			return {
				kind: "diff",
				text: `[harness verification] \`${config.command}\`: no new output lines since the last check (exit ${run.exitCode}, ${seconds}s).`,
			};
		}
		const shown = added.slice(0, config.maxNew);
		const lines = shown.map((line) => `  ${clipLine(line, MAX_LINE_CHARS)}`);
		if (added.length > shown.length) {
			lines.push(`  … ${added.length - shown.length} more line(s) in ${config.logPath}`);
		}
		return {
			kind: "diff",
			text: [
				`[harness verification] \`${config.command}\`: ${added.length} new output ` +
					`line(s) since the last check (exit ${run.exitCode}, ${seconds}s)` +
					`${removed.length > 0 ? `, ${removed.length} resolved` : ""}:`,
				...lines,
				`Full output: ${config.logPath}`,
			].join("\n"),
		};
	}

	async function runTestsDeterminismAndDiff(
		ctx: ExtensionContext,
		config: TestsConfig,
	): Promise<Verdict> {
		const run = await runCommand(
			pi,
			ctx.cwd,
			config.command,
			config.timeoutSeconds,
			ctx.signal,
		);
		writeCheckLog(ctx.cwd, config.logPath, run);
		if (run.error) {
			return {
				kind: "error",
				text: `[harness determinism] check could not run: ${run.error}`,
			};
		}
		if (run.timedOut) {
			return {
				kind: "timeout",
				text: `[harness determinism] check timed out after ${config.timeoutSeconds}s; no verdict this round.`,
			};
		}
		const current = normalizeOutputLines(run.output);
		const seconds = (run.durationMs / 1000).toFixed(1);
		if (testsBaseline === undefined) {
			testsBaseline = current;
			if (run.exitCode === 0 && current.length === 0) {
				return { kind: "baseline", text: "" };
			}
			return {
				kind: "baseline",
				text:
					`[harness determinism] baseline established (exit ${run.exitCode}, ` +
					`${current.length} violation line(s), ${seconds}s). Later test edits report ` +
					`only newly introduced violations. Full output: ${config.logPath}`,
			};
		}
		const { added, removed } = diffOutputLines(testsBaseline, current);
		testsBaseline = current;
		if (added.length === 0) {
			if (removed.length > 0) {
				return {
					kind: "diff",
					text: `[harness determinism] ${removed.length} violation(s) resolved (exit ${run.exitCode}, ${seconds}s).`,
				};
			}
			return { kind: "diff", text: "" };
		}
		const shown = added.slice(0, config.maxViolations);
		const lines = shown.map((line) => `  ${clipLine(line, MAX_LINE_CHARS)}`);
		if (added.length > shown.length) {
			lines.push(`  … ${added.length - shown.length} more line(s) in ${config.logPath}`);
		}
		return {
			kind: "diff",
			text: [
				`[harness determinism] ${added.length} new violation(s) (exit ${run.exitCode}, ` +
					`${seconds}s)${removed.length > 0 ? `, ${removed.length} resolved` : ""}:`,
				...lines,
				`Fix these before continuing — timing-based waits do not count. Full output: ${config.logPath}`,
			].join("\n"),
		};
	}

	async function runArchitectureAndDiff(
		ctx: ExtensionContext,
		config: ArchitectureConfig,
	): Promise<Verdict> {
		const run = await runCommand(
			pi,
			ctx.cwd,
			config.command,
			config.timeoutSeconds,
			ctx.signal,
		);
		writeCheckLog(ctx.cwd, config.logPath, run);
		if (run.error) {
			return {
				kind: "error",
				text: `[harness architecture] check could not run: ${run.error}`,
			};
		}
		if (run.timedOut) {
			return {
				kind: "timeout",
				text: `[harness architecture] check timed out after ${config.timeoutSeconds}s; no verdict this round.`,
			};
		}
		const current = normalizeOutputLines(run.output);
		const seconds = (run.durationMs / 1000).toFixed(1);
		if (archBaseline === undefined) {
			archBaseline = current;
			if (run.exitCode === 0 && current.length === 0) {
				return { kind: "baseline", text: "" };
			}
			return {
				kind: "baseline",
				text:
					`[harness architecture] baseline established (exit ${run.exitCode}, ` +
					`${current.length} violation line(s), ${seconds}s). Later edits report ` +
					`only newly introduced boundary violations. Full output: ${config.logPath}`,
			};
		}
		const { added, removed } = diffOutputLines(archBaseline, current);
		archBaseline = current;
		if (added.length === 0) {
			if (removed.length > 0) {
				return {
					kind: "diff",
					text: `[harness architecture] ${removed.length} boundary violation(s) resolved (exit ${run.exitCode}, ${seconds}s).`,
				};
			}
			return { kind: "diff", text: "" };
		}
		const shown = added.slice(0, config.maxViolations);
		const lines = shown.map((line) => `  ${clipLine(line, MAX_LINE_CHARS)}`);
		if (added.length > shown.length) {
			lines.push(`  … ${added.length - shown.length} more line(s) in ${config.logPath}`);
		}
		return {
			kind: "diff",
			text: [
				`[harness architecture] ${added.length} new boundary violation(s) (exit ${run.exitCode}, ` +
					`${seconds}s)${removed.length > 0 ? `, ${removed.length} resolved` : ""}:`,
				...lines,
				`Fix these architectural boundary violations before continuing. Full output: ${config.logPath}`,
			].join("\n"),
		};
	}

	async function safeRun(fn: () => Promise<Verdict>, label: string): Promise<Verdict> {
		try {
			return await fn();
		} catch (err) {
			const detail = err instanceof Error ? err.message : String(err);
			return { kind: "error", text: `[${label}] check runner failed: ${detail}` };
		}
	}

	function getScheduler(debounceMs: number): CoalescedScheduler<Verdict> {
		if (!scheduler) {
			scheduler = createCoalescedScheduler<Verdict>(
				debounceMs,
				{ kind: "disabled", text: "" },
				{ deduplicate: true },
			);
		}
		return scheduler;
	}

	function getTestsScheduler(): CoalescedScheduler<Verdict> {
		if (!testsScheduler) {
			testsScheduler = createCoalescedScheduler<Verdict>(0, {
				kind: "disabled",
				text: "",
			});
		}
		return testsScheduler;
	}

	function getArchScheduler(): CoalescedScheduler<Verdict> {
		if (!archScheduler) {
			archScheduler = createCoalescedScheduler<Verdict>(
				0,
				{ kind: "disabled", text: "" },
				{ deduplicate: true },
			);
		}
		return archScheduler;
	}

	pi.on("session_start", async (_event, ctx) => {
		baseline = undefined;
		testsBaseline = undefined;
		archBaseline = undefined;
		pendingVerification = false;
		scheduler?.cancel();
		scheduler = undefined;
		testsScheduler?.cancel();
		testsScheduler = undefined;
		archScheduler?.cancel();
		archScheduler = undefined;
		const loaded = getConfig(ctx.cwd);
		if (!loaded) return;
		if (loaded.verification && !loaded.verification.command.includes("{file}")) {
			const vConfig = loaded.verification;
			getScheduler(vConfig.debounceMs).enqueue(() =>
				safeRun(() => runVerificationAndDiff(ctx, vConfig), "harness verification"),
			);
		}
		if (loaded.tests) {
			const tConfig = loaded.tests;
			getTestsScheduler().enqueue(() =>
				safeRun(() => runTestsDeterminismAndDiff(ctx, tConfig), "harness determinism"),
			);
		}
		if (loaded.architecture) {
			const aConfig = loaded.architecture;
			getArchScheduler().enqueue(() =>
				safeRun(() => runArchitectureAndDiff(ctx, aConfig), "harness architecture"),
			);
		}
	});

	pi.on("session_shutdown", async () => {
		pendingVerification = false;
		scheduler?.cancel();
		scheduler = undefined;
		testsScheduler?.cancel();
		testsScheduler = undefined;
		archScheduler?.cancel();
		archScheduler = undefined;
	});

	pi.on("turn_end", async (event: TurnEndEvent, ctx) => {
		if (!pendingVerification) return undefined;
		pendingVerification = false;
		const loaded = getConfig(ctx.cwd);
		if (!loaded?.verification) return undefined;
		const vConfig = loaded.verification;
		if (vConfig.trigger !== "turn_end" || vConfig.command.includes("{file}")) return undefined;
		const verdict = await getScheduler(vConfig.debounceMs).schedule(() =>
			safeRun(() => runVerificationAndDiff(ctx, vConfig), "harness verification"),
		);
		if (verdict.kind === "disabled" || verdict.text === "") return undefined;
		return {
			entries: [
				...(event.entries ?? []),
				{
					type: "custom_message",
					customType: "verification-loop",
					content: verdict.text,
					display: false,
				},
			],
		};
	});

	pi.on("tool_result", async (event, ctx) => {
		if (event.toolName !== "edit" && event.toolName !== "write") return undefined;
		if (event.isError === true) return undefined;
		const loaded = getConfig(ctx.cwd);
		if (!loaded) return undefined;
		const rawPath = event.input.path;
		if (typeof rawPath !== "string" || rawPath === "") return undefined;
		const relativePath = toRelativePosix(rawPath, ctx.cwd);

		const notes: string[] = [];

		if (loaded.verification) {
			const vConfig = loaded.verification;
			const watched =
				!vConfig.watch ||
				vConfig.watch.length === 0 ||
				matchesAnyGlob(relativePath, vConfig.watch);
			if (watched) {
				if (vConfig.command.includes("{file}")) {
					const cmd = vConfig.command.replace(/\{file\}/g, shellQuote(relativePath));
					const run = await runCommand(pi, ctx.cwd, cmd, vConfig.timeoutSeconds, ctx.signal);
					writeCheckLog(ctx.cwd, vConfig.logPath, run);
					if (run.error) {
						notes.push(`[harness verification] \`${cmd}\` could not run: ${run.error}`);
					} else if (run.timedOut) {
						notes.push(
							`[harness verification] \`${cmd}\` timed out after ${vConfig.timeoutSeconds}s.`,
						);
					} else if (run.exitCode !== 0) {
						notes.push(
							`[harness verification] \`${cmd}\` failed (exit ${run.exitCode}):\n` +
								clipTail(run.output, MAX_RELATED_TAIL_LINES, MAX_LINE_CHARS),
						);
					}
				} else if (vConfig.trigger === "turn_end") {
					pendingVerification = true;
				} else {
					const verdict = await getScheduler(vConfig.debounceMs).schedule(() =>
						safeRun(() => runVerificationAndDiff(ctx, vConfig), "harness verification"),
					);
					if (verdict.kind !== "disabled" && verdict.text !== "") {
						notes.push(verdict.text);
					}
				}
			}
		}

		if (loaded.architecture && matchesAnyGlob(relativePath, loaded.architecture.watch)) {
			const aConfig = loaded.architecture;
			const verdict = await getArchScheduler().schedule(() =>
				safeRun(() => runArchitectureAndDiff(ctx, aConfig), "harness architecture"),
			);
			if (verdict.kind !== "disabled" && verdict.text !== "") {
				notes.push(verdict.text);
			}
		}

		const testInclude = loaded.tests?.include ?? DEFAULT_TEST_INCLUDE;
		const isTestFile = matchesAnyGlob(relativePath, testInclude);

		if (loaded.tests && isTestFile) {
			const tConfig = loaded.tests;
			const verdict = await getTestsScheduler().schedule(() =>
				safeRun(() => runTestsDeterminismAndDiff(ctx, tConfig), "harness determinism"),
			);
			if (verdict.kind !== "disabled" && verdict.text !== "") {
				notes.push(verdict.text);
			}
		}

		const relatedInclude = loaded.verification?.relatedTestInclude ?? testInclude;
		if (
			loaded.verification?.relatedTestCommand &&
			matchesAnyGlob(relativePath, relatedInclude)
		) {
			const template = loaded.verification.relatedTestCommand;
			const cmd = template.replace(/\{file\}/g, shellQuote(relativePath));
			const run = await runCommand(
				pi,
				ctx.cwd,
				cmd,
				loaded.verification.timeoutSeconds,
				ctx.signal,
			);
			if (run.error) {
				notes.push(`[harness related-test] \`${cmd}\` could not run: ${run.error}`);
			} else if (run.timedOut) {
				notes.push(
					`[harness related-test] \`${cmd}\` timed out after ${loaded.verification.timeoutSeconds}s.`,
				);
			} else if (run.exitCode !== 0) {
				notes.push(
					`[harness related-test] \`${cmd}\` failed (exit ${run.exitCode}):\n` +
						clipTail(run.output, MAX_RELATED_TAIL_LINES, MAX_LINE_CHARS),
				);
			}
		}

		if (notes.length === 0) return undefined;
		const content = [...event.content, { type: "text" as const, text: `\n${notes.join("\n")}` }];
		return event.structuredContent !== undefined
			? { content, structuredContent: event.structuredContent }
			: { content };
	});
}
