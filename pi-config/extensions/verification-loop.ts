import { existsSync } from "node:fs";
import { join } from "node:path";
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
	appendToolResultText,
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
	text: string;
}

interface DiffCheckSpec {
	prefix: string;
	subject: string;
	command: string;
	timeoutSeconds: number;
	maxLines: number;
	logPath: string;
	debounceMs: number;
	deduplicate: boolean;
	filterNoise: boolean;
	quietWhenClean: boolean;
	lineLabel: string;
	baselineHint: string;
	addedLabel: string;
	resolvedLabel: string;
	noNewText?: (exitCode: number, seconds: string) => string;
	remedyLine?: string;
}

interface DiffCheckRunner {
	enqueue(ctx: ExtensionContext): void;
	schedule(ctx: ExtensionContext): Promise<Verdict>;
	reset(): void;
	cancel(): void;
}

function shellQuote(value: string): string {
	return `'${value.replace(/'/g, "'\\''")}'`;
}

function hasFilePlaceholder(command: string): boolean {
	return command.includes("{file}");
}

function hasFilesPlaceholder(command: string): boolean {
	return command.includes("{files}");
}

function hasAnyFilePlaceholder(command: string): boolean {
	return hasFilePlaceholder(command) || hasFilesPlaceholder(command);
}

function createDiffCheckRunner(pi: ExtensionAPI, spec: DiffCheckSpec): DiffCheckRunner {
	let baseline: string[] | undefined;
	let scheduler: CoalescedScheduler<Verdict> | undefined;

	function getScheduler(): CoalescedScheduler<Verdict> {
		if (!scheduler) {
			scheduler = createCoalescedScheduler<Verdict>(
				spec.debounceMs,
				{ kind: "disabled", text: "" },
				spec.deduplicate ? { deduplicate: true } : undefined,
			);
		}
		return scheduler;
	}

	async function run(ctx: ExtensionContext): Promise<Verdict> {
		try {
			const result = await runCommand(pi, ctx.cwd, spec.command, spec.timeoutSeconds, ctx.signal);
			writeCheckLog(ctx.cwd, spec.logPath, result);
			if (result.error) {
				return {
					kind: "error",
					text: `[${spec.prefix}] ${spec.subject} could not run: ${result.error}`,
				};
			}
			if (result.timedOut) {
				return {
					kind: "timeout",
					text: `[${spec.prefix}] ${spec.subject} timed out after ${spec.timeoutSeconds}s; no verdict this round.`,
				};
			}
			const normalized = normalizeOutputLines(result.output);
			const current = spec.filterNoise ? filterDiagnosticNoise(normalized) : normalized;
			const seconds = (result.durationMs / 1000).toFixed(1);
			if (baseline === undefined) {
				baseline = current;
				if (spec.quietWhenClean && result.exitCode === 0 && current.length === 0) {
					return { kind: "baseline", text: "" };
				}
				const header = spec.filterNoise
					? `[${spec.prefix}] baseline established for ${spec.subject}`
					: `[${spec.prefix}] baseline established`;
				return {
					kind: "baseline",
					text:
						`${header} (exit ${result.exitCode}, ${current.length} ${spec.lineLabel}, ${seconds}s). ` +
						`${spec.baselineHint} Full output: ${spec.logPath}`,
				};
			}
			const { added, removed } = diffOutputLines(baseline, current);
			baseline = current;
			if (added.length === 0) {
				if (removed.length > 0) {
					const prefix = spec.filterNoise
						? `[${spec.prefix}] ${spec.subject}: `
						: `[${spec.prefix}] `;
					return {
						kind: "diff",
						text: `${prefix}${removed.length} ${spec.resolvedLabel} (exit ${result.exitCode}, ${seconds}s).`,
					};
				}
				if (spec.quietWhenClean && result.exitCode === 0) {
					return { kind: "diff", text: "" };
				}
				return {
					kind: "diff",
					text: spec.noNewText ? spec.noNewText(result.exitCode, seconds) : "",
				};
			}
			const shown = added.slice(0, spec.maxLines);
			const lines = shown.map((line) => `  ${clipLine(line, MAX_LINE_CHARS)}`);
			if (added.length > shown.length) {
				lines.push(`  … ${added.length - shown.length} more line(s) in ${spec.logPath}`);
			}
			const heading = spec.filterNoise
				? `[${spec.prefix}] ${spec.subject}: ${added.length} ${spec.addedLabel}`
				: `[${spec.prefix}] ${added.length} ${spec.addedLabel}`;
			const footer = spec.remedyLine
				? `${spec.remedyLine} Full output: ${spec.logPath}`
				: `Full output: ${spec.logPath}`;
			return {
				kind: "diff",
				text: [
					`${heading} (exit ${result.exitCode}, ${seconds}s)${removed.length > 0 ? `, ${removed.length} resolved` : ""}:`,
					...lines,
					footer,
				].join("\n"),
			};
		} catch (err) {
			const detail = err instanceof Error ? err.message : String(err);
			return { kind: "error", text: `[${spec.prefix}] check runner failed: ${detail}` };
		}
	}

	return {
		enqueue(ctx) {
			getScheduler().enqueue(() => run(ctx));
		},
		schedule(ctx) {
			return getScheduler().schedule(() => run(ctx));
		},
		reset() {
			baseline = undefined;
			scheduler?.cancel();
			scheduler = undefined;
		},
		cancel() {
			scheduler?.cancel();
			scheduler = undefined;
		},
	};
}

export default function (pi: ExtensionAPI) {
	let cached: LoadedConfig | undefined;
	let disabledReason: string | undefined;
	let pendingVerification = false;
	const pendingFiles = new Set<string>();
	let verificationRunner: DiffCheckRunner | undefined;
	let testsRunner: DiffCheckRunner | undefined;
	let archRunner: DiffCheckRunner | undefined;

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
					timeoutSeconds: getNumber(tSection, "timeoutSeconds", DEFAULT_TESTS_TIMEOUT_SECONDS),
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
					timeoutSeconds: getNumber(aSection, "timeoutSeconds", DEFAULT_ARCH_TIMEOUT_SECONDS),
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

	function ensureVerificationRunner(config: VerificationConfig): DiffCheckRunner {
		if (!verificationRunner) {
			verificationRunner = createDiffCheckRunner(pi, {
				prefix: "harness verification",
				subject: `\`${config.command}\``,
				command: config.command,
				timeoutSeconds: config.timeoutSeconds,
				maxLines: config.maxNew,
				logPath: config.logPath,
				debounceMs: config.debounceMs,
				deduplicate: true,
				filterNoise: true,
				quietWhenClean: config.quietWhenClean,
				lineLabel: "output line(s)",
				baselineHint: "Later edits report only newly introduced lines.",
				addedLabel: "new output line(s) since the last check",
				resolvedLabel: "line(s) resolved",
				noNewText: (exitCode, seconds) =>
					`[harness verification] \`${config.command}\`: no new output lines since the last check (exit ${exitCode}, ${seconds}s).`,
			});
		}
		return verificationRunner;
	}

	function ensureTestsRunner(config: TestsConfig): DiffCheckRunner {
		if (!testsRunner) {
			testsRunner = createDiffCheckRunner(pi, {
				prefix: "harness determinism",
				subject: "check",
				command: config.command,
				timeoutSeconds: config.timeoutSeconds,
				maxLines: config.maxViolations,
				logPath: config.logPath,
				debounceMs: 0,
				deduplicate: false,
				filterNoise: false,
				quietWhenClean: true,
				lineLabel: "violation line(s)",
				baselineHint: "Later test edits report only newly introduced violations.",
				addedLabel: "new violation(s)",
				resolvedLabel: "violation(s) resolved",
				remedyLine: "Fix these before continuing — timing-based waits do not count.",
			});
		}
		return testsRunner;
	}

	function ensureArchRunner(config: ArchitectureConfig): DiffCheckRunner {
		if (!archRunner) {
			archRunner = createDiffCheckRunner(pi, {
				prefix: "harness architecture",
				subject: "check",
				command: config.command,
				timeoutSeconds: config.timeoutSeconds,
				maxLines: config.maxViolations,
				logPath: config.logPath,
				debounceMs: 0,
				deduplicate: true,
				filterNoise: false,
				quietWhenClean: true,
				lineLabel: "violation line(s)",
				baselineHint: "Later edits report only newly introduced boundary violations.",
				addedLabel: "new boundary violation(s)",
				resolvedLabel: "boundary violation(s) resolved",
				remedyLine: "Fix these architectural boundary violations before continuing.",
			});
		}
		return archRunner;
	}

	function resetRunners(): void {
		pendingVerification = false;
		pendingFiles.clear();
		verificationRunner?.reset();
		testsRunner?.reset();
		archRunner?.reset();
		verificationRunner = undefined;
		testsRunner = undefined;
		archRunner = undefined;
	}

	pi.on("session_start", async (_event, ctx) => {
		resetRunners();
		const loaded = getConfig(ctx.cwd);
		if (!loaded) return;
		if (loaded.verification && !hasAnyFilePlaceholder(loaded.verification.command)) {
			ensureVerificationRunner(loaded.verification).enqueue(ctx);
		}
		if (loaded.tests) {
			ensureTestsRunner(loaded.tests).enqueue(ctx);
		}
		if (loaded.architecture) {
			ensureArchRunner(loaded.architecture).enqueue(ctx);
		}
	});

	pi.on("session_shutdown", async () => {
		pendingVerification = false;
		pendingFiles.clear();
		verificationRunner?.cancel();
		testsRunner?.cancel();
		archRunner?.cancel();
		verificationRunner = undefined;
		testsRunner = undefined;
		archRunner = undefined;
	});

	pi.on("turn_end", async (event: TurnEndEvent, ctx) => {
		if (!pendingVerification) return undefined;
		pendingVerification = false;
		const loaded = getConfig(ctx.cwd);
		if (!loaded?.verification) {
			pendingFiles.clear();
			return undefined;
		}
		const vConfig = loaded.verification;
		if (vConfig.trigger !== "turn_end" || hasFilePlaceholder(vConfig.command)) {
			pendingFiles.clear();
			return undefined;
		}
		if (hasFilesPlaceholder(vConfig.command)) {
			const files = [...pendingFiles].filter((f) => existsSync(join(ctx.cwd, f)));
			pendingFiles.clear();
			if (files.length === 0) return undefined;
			const cmd = vConfig.command.replace(/\{files\}/g, files.map(shellQuote).join(" "));
			const run = await runCommand(pi, ctx.cwd, cmd, vConfig.timeoutSeconds, ctx.signal);
			writeCheckLog(ctx.cwd, vConfig.logPath, run);
			let text = "";
			if (run.error) {
				text = `[harness verification] \`${cmd}\` could not run: ${run.error}`;
			} else if (run.timedOut) {
				text = `[harness verification] \`${cmd}\` timed out after ${vConfig.timeoutSeconds}s.`;
			} else if (run.exitCode !== 0) {
				text =
					`[harness verification] \`${cmd}\` failed (exit ${run.exitCode}):\n` +
					clipTail(run.output, MAX_RELATED_TAIL_LINES, MAX_LINE_CHARS);
			}
			if (!text) return undefined;
			return {
				entries: [
					...(event.entries ?? []),
					{
						type: "custom_message",
						customType: "verification-loop",
						content: text,
						display: false,
					},
				],
			};
		}
		const verdict = await ensureVerificationRunner(vConfig).schedule(ctx);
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
				if (hasFilePlaceholder(vConfig.command)) {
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
				} else if (hasFilesPlaceholder(vConfig.command)) {
					if (vConfig.trigger === "turn_end") {
						pendingFiles.add(relativePath);
						pendingVerification = true;
					} else {
						const cmd = vConfig.command.replace(/\{files\}/g, shellQuote(relativePath));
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
					}
				} else if (vConfig.trigger === "turn_end") {
					pendingVerification = true;
				} else {
					const verdict = await ensureVerificationRunner(vConfig).schedule(ctx);
					if (verdict.kind !== "disabled" && verdict.text !== "") {
						notes.push(verdict.text);
					}
				}
			}
		}

		if (loaded.architecture && matchesAnyGlob(relativePath, loaded.architecture.watch)) {
			const verdict = await ensureArchRunner(loaded.architecture).schedule(ctx);
			if (verdict.kind !== "disabled" && verdict.text !== "") {
				notes.push(verdict.text);
			}
		}

		const testInclude = loaded.tests?.include ?? DEFAULT_TEST_INCLUDE;
		const isTestFile = matchesAnyGlob(relativePath, testInclude);

		if (loaded.tests && isTestFile) {
			const verdict = await ensureTestsRunner(loaded.tests).schedule(ctx);
			if (verdict.kind !== "disabled" && verdict.text !== "") {
				notes.push(verdict.text);
			}
		}

		const relatedInclude = loaded.verification?.relatedTestInclude ?? testInclude;
		if (
			loaded.verification?.relatedTestCommand &&
			matchesAnyGlob(relativePath, relatedInclude)
		) {
			const cmd = loaded.verification.relatedTestCommand.replace(
				/\{file\}/g,
				shellQuote(relativePath),
			);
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
		return appendToolResultText(event, notes.join("\n"));
	});
}
