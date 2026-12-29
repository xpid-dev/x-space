import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
	appendToolResultText,
	extractResultText,
	maskShellQuotedStrings,
	splitShellPipelineStages,
	splitShellSegments,
} from "./lib/verification.ts";

const BLOCK_THRESHOLD = 5;
const TERMINATE_THRESHOLD = 8;
const FAILED_EDIT_NUDGE_THRESHOLD = 3;
const FAILED_TEST_NUDGE_THRESHOLD = 4;
const UNKNOWN_TOOL_NUDGE_THRESHOLD = 3;
const OSCILLATION_WINDOW = 6;
const UNKNOWN_TOOL_RE = /\bTool\s+(\S+)\s+not found\b/i;
const TEST_RUNNER_STAGE_RE =
	/\b(?:vitest|jest|mocha|playwright\s+test|node\s+--test|(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:test|test:e2e|verify|verify:fast))\b/;
const VOLATILE_RUNNER_FLAG_RE =
	/\s+--(?:workers|reporter|project|retries|timeout)(?:=\S+|\s+\S+)/g;
const SHELL_REDIRECT_RE = /\s*(?:[0-9]*>&[0-9]+|[0-9]*>>?\s*\S+)/g;

function extractTestCommandKey(command: string): string | undefined {
	let matched: string | undefined;
	for (const segment of splitShellSegments(command)) {
		for (const stage of splitShellPipelineStages(segment)) {
			const masked = maskShellQuotedStrings(stage);
			if (!TEST_RUNNER_STAGE_RE.test(masked)) continue;
			const normalized = stage
				.replace(SHELL_REDIRECT_RE, "")
				.replace(VOLATILE_RUNNER_FLAG_RE, "")
				.replace(/\s+/g, " ")
				.trim();
			if (normalized) matched = normalized;
		}
	}
	return matched;
}

function stableStringify(value: unknown): string {
	if (value === null || typeof value !== "object") return JSON.stringify(value);
	if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
	const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
		a.localeCompare(b),
	);
	return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(",")}}`;
}

export default function (pi: ExtensionAPI) {
	let lastSignature = "";
	let consecutiveCount = 0;
	let consecutiveUnknownToolCount = 0;
	let recentSignatures: string[] = [];
	const failedEditCounts = new Map<string, number>();
	const failedTestCounts = new Map<string, number>();

	pi.on("session_start", () => {
		lastSignature = "";
		consecutiveCount = 0;
		consecutiveUnknownToolCount = 0;
		recentSignatures = [];
		failedEditCounts.clear();
		failedTestCounts.clear();
	});

	pi.on("tool_call", (event) => {
		const signature = `${event.toolName}:${stableStringify(event.input)}`;
		if (signature === lastSignature) {
			consecutiveCount += 1;
		} else {
			lastSignature = signature;
			consecutiveCount = 1;
		}

		recentSignatures.push(signature);
		if (recentSignatures.length > OSCILLATION_WINDOW) {
			recentSignatures.shift();
		}

		if (consecutiveCount >= TERMINATE_THRESHOLD) {
			return {
				block: true,
				terminate: true,
				reason:
					`Loop guard: terminating after ${consecutiveCount} consecutive identical ` +
					`${event.toolName} calls with no progress.`,
			};
		}

		if (consecutiveCount >= BLOCK_THRESHOLD) {
			return {
				block: true,
				reason:
					`Loop guard: you repeated the exact same ${event.toolName} call ` +
					`${consecutiveCount} times in a row. Stop repeating it, diagnose why it is ` +
					`not progressing, and either try a different approach or summarize the blocker and finish.`,
			};
		}

		if (
			recentSignatures.length === OSCILLATION_WINDOW &&
			recentSignatures[0] === recentSignatures[2] &&
			recentSignatures[2] === recentSignatures[4] &&
			recentSignatures[1] === recentSignatures[3] &&
			recentSignatures[3] === recentSignatures[5] &&
			recentSignatures[0] !== recentSignatures[1]
		) {
			return {
				block: true,
				reason:
					"Loop guard: alternating 2-call oscillation detected. Attack the premise — " +
					"step back and diagnose the root cause instead of toggling between the same two calls.",
			};
		}

		return undefined;
	});

	pi.on("tool_result", (event) => {
		if (event.isError === true) {
			const match = UNKNOWN_TOOL_RE.exec(extractResultText(event.content));
			if (match) {
				consecutiveUnknownToolCount += 1;
				if (consecutiveUnknownToolCount >= UNKNOWN_TOOL_NUDGE_THRESHOLD) {
					const badName = match[1];
					const nudge =
						`[loop guard] ${consecutiveUnknownToolCount} consecutive unknown-tool error(s) ` +
						`(latest: \`${badName}\`). Call tools by their exact bare name without dotted ` +
						`prefixes or duplicated names (e.g. read, edit, write, bash, grep, find, ls).`;
					return appendToolResultText(event, nudge);
				}
				return undefined;
			}
		}
		consecutiveUnknownToolCount = 0;

		if (event.toolName === "bash") {
			const command = typeof event.input?.command === "string" ? event.input.command : "";
			const testKey = command ? extractTestCommandKey(command) : undefined;
			if (!testKey) return undefined;
			if (event.isError !== true) {
				failedTestCounts.delete(testKey);
				if (/\b(?:npm|pnpm|yarn|bun)\s+run\s+verify\b(?!:fast)/.test(testKey)) {
					failedTestCounts.clear();
				}
				return undefined;
			}
			const count = (failedTestCounts.get(testKey) ?? 0) + 1;
			failedTestCounts.set(testKey, count);
			if (count < FAILED_TEST_NUDGE_THRESHOLD) return undefined;
			const nudge =
				`[loop guard] ${count} consecutive failing run(s) of \`${testKey}\`. ` +
				`Attack the premise — stop editing and re-running blindly; inspect the actual runtime state, ` +
				`DOM, or failing assertion directly before attempting another fix.`;
			return appendToolResultText(event, nudge);
		}

		const rawPath = event.input?.path;
		const path = typeof rawPath === "string" && rawPath !== "" ? rawPath : undefined;
		if (!path) return undefined;

		if (event.toolName === "read" && event.isError !== true) {
			failedEditCounts.delete(path);
			return undefined;
		}

		if (event.toolName !== "edit") return undefined;

		if (event.isError !== true) {
			failedEditCounts.delete(path);
			return undefined;
		}

		const count = (failedEditCounts.get(path) ?? 0) + 1;
		failedEditCounts.set(path, count);
		if (count < FAILED_EDIT_NUDGE_THRESHOLD) return undefined;

		const nudge =
			`[loop guard] ${count} consecutive failed edit(s) on \`${path}\`. ` +
			`Re-read the file around the target lines before trying another edit.`;
		return appendToolResultText(event, nudge);
	});
}
