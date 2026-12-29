import { existsSync } from "node:fs";
import { join } from "node:path";
import type { ExtensionAPI, ExtensionContext, TurnEndEvent } from "@earendil-works/pi-coding-agent";
import { getNumber, getSection, getString, getStringArray, loadPolicy } from "./lib/policy.ts";
import {
	appendToolResultText,
	clipTail,
	matchesAnyGlob,
	runCommand,
	stripAnsi,
	toRelativePosix,
	writeCheckLog,
} from "./lib/verification.ts";

const DEFAULT_TIMEOUT_SECONDS = 300;
const DEFAULT_RELATED_TEST_INCLUDE = ["**/*.test.*", "**/*.spec.*"];
const MAX_LINE_CHARS = 240;
const MAX_TAIL_LINES = 25;

type VerificationTrigger = "edit" | "turn_end";

interface VerificationConfig {
	command: string;
	timeoutSeconds: number;
	watch: string[] | undefined;
	trigger: VerificationTrigger;
	relatedTestCommand: string | undefined;
	relatedTestInclude: string[];
	logPath: string;
}

function shellQuote(value: string): string {
	return `'${value.replace(/'/g, "'\\''")}'`;
}

function formatRunFailure(
	prefix: string,
	cmd: string,
	run: Awaited<ReturnType<typeof runCommand>>,
	timeoutSeconds: number,
): string {
	if (run.error) {
		return `[${prefix}] \`${cmd}\` could not run: ${run.error}`;
	}
	if (run.timedOut) {
		return `[${prefix}] \`${cmd}\` timed out after ${timeoutSeconds}s.`;
	}
	if (run.exitCode !== 0) {
		return (
			`[${prefix}] \`${cmd}\` failed (exit ${run.exitCode}):\n` +
			clipTail(stripAnsi(run.output), MAX_TAIL_LINES, MAX_LINE_CHARS)
		);
	}
	return "";
}

export default function (pi: ExtensionAPI) {
	let cached: VerificationConfig | undefined;
	let disabledReason: string | undefined;
	let pendingVerification = false;
	const pendingFiles = new Set<string>();

	function getConfig(cwd: string): VerificationConfig | undefined {
		if (cached) return cached;
		if (disabledReason !== undefined) return undefined;
		const { policy, error, path } = loadPolicy(cwd);
		if (!policy) {
			disabledReason = error ?? "unusable policy";
			return undefined;
		}
		const section = getSection(policy, "verification");
		const command = getString(section, "command");
		if (!command) {
			disabledReason = `no verification.command in ${path}`;
			return undefined;
		}
		const rawTrigger = getString(section, "trigger");
		const trigger: VerificationTrigger = rawTrigger === "turn_end" ? "turn_end" : "edit";
		cached = {
			command,
			timeoutSeconds: getNumber(section, "timeoutSeconds", DEFAULT_TIMEOUT_SECONDS),
			watch: getStringArray(section, "watch"),
			trigger,
			relatedTestCommand: getString(section, "relatedTestCommand"),
			relatedTestInclude:
				getStringArray(section, "relatedTestInclude") ?? DEFAULT_RELATED_TEST_INCLUDE,
			logPath: getString(section, "logPath") ?? ".harness/verification.log",
		};
		return cached;
	}

	pi.on("session_start", () => {
		cached = undefined;
		disabledReason = undefined;
		pendingVerification = false;
		pendingFiles.clear();
	});

	pi.on("session_shutdown", () => {
		pendingVerification = false;
		pendingFiles.clear();
	});

	pi.on("turn_end", async (event: TurnEndEvent, ctx: ExtensionContext) => {
		if (!pendingVerification) return undefined;
		pendingVerification = false;
		const config = getConfig(ctx.cwd);
		if (!config || config.trigger !== "turn_end") {
			pendingFiles.clear();
			return undefined;
		}

		let cmd = config.command;
		if (cmd.includes("{files}")) {
			const files = [...pendingFiles].filter((f) => existsSync(join(ctx.cwd, f)));
			pendingFiles.clear();
			if (files.length === 0) return undefined;
			cmd = cmd.replace(/\{files\}/g, files.map(shellQuote).join(" "));
		} else {
			pendingFiles.clear();
		}

		const run = await runCommand(pi, ctx.cwd, cmd, config.timeoutSeconds, ctx.signal);
		writeCheckLog(ctx.cwd, config.logPath, run);
		const text = formatRunFailure("harness verification", cmd, run, config.timeoutSeconds);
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
	});

	pi.on("tool_result", async (event, ctx: ExtensionContext) => {
		if (event.toolName !== "edit" && event.toolName !== "write") return undefined;
		if (event.isError === true) return undefined;
		const config = getConfig(ctx.cwd);
		if (!config) return undefined;
		const rawPath = event.input.path;
		if (typeof rawPath !== "string" || rawPath === "") return undefined;
		const relativePath = toRelativePosix(rawPath, ctx.cwd);

		const notes: string[] = [];

		const watched =
			!config.watch || config.watch.length === 0 || matchesAnyGlob(relativePath, config.watch);
		if (watched) {
			if (config.command.includes("{file}")) {
				const cmd = config.command.replace(/\{file\}/g, shellQuote(relativePath));
				const run = await runCommand(pi, ctx.cwd, cmd, config.timeoutSeconds, ctx.signal);
				writeCheckLog(ctx.cwd, config.logPath, run);
				const text = formatRunFailure("harness verification", cmd, run, config.timeoutSeconds);
				if (text) notes.push(text);
			} else if (config.trigger === "turn_end") {
				if (config.command.includes("{files}")) {
					pendingFiles.add(relativePath);
				}
				pendingVerification = true;
			} else {
				const cmd = config.command.includes("{files}")
					? config.command.replace(/\{files\}/g, shellQuote(relativePath))
					: config.command;
				const run = await runCommand(pi, ctx.cwd, cmd, config.timeoutSeconds, ctx.signal);
				writeCheckLog(ctx.cwd, config.logPath, run);
				const text = formatRunFailure("harness verification", cmd, run, config.timeoutSeconds);
				if (text) notes.push(text);
			}
		}

		if (config.relatedTestCommand && matchesAnyGlob(relativePath, config.relatedTestInclude)) {
			const cmd = config.relatedTestCommand.replace(/\{file\}/g, shellQuote(relativePath));
			const run = await runCommand(pi, ctx.cwd, cmd, config.timeoutSeconds, ctx.signal);
			const text = formatRunFailure("harness related-test", cmd, run, config.timeoutSeconds);
			if (text) notes.push(text);
		}

		if (notes.length === 0) return undefined;
		return appendToolResultText(event, notes.join("\n"));
	});
}
