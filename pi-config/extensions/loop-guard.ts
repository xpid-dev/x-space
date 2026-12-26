/**
 * Benchmark loop guard extension.
 *
 * Prevents stalled sessions from burning turns on identical repeats, 2-call
 * oscillations, or repeated blind edit failures on the same file.
 * Applies identically to every evaluated model.
 */
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const BLOCK_THRESHOLD = 5;
const TERMINATE_THRESHOLD = 8;
const FAILED_EDIT_NUDGE_THRESHOLD = 3;
const UNKNOWN_TOOL_NUDGE_THRESHOLD = 3;
const OSCILLATION_WINDOW = 6;
const UNKNOWN_TOOL_RE = /\bTool\s+(\S+)\s+not found\b/i;

function extractText(content: unknown): string {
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

	pi.on("session_start", () => {
		lastSignature = "";
		consecutiveCount = 0;
		consecutiveUnknownToolCount = 0;
		recentSignatures = [];
		failedEditCounts.clear();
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
			const match = UNKNOWN_TOOL_RE.exec(extractText(event.content));
			if (match) {
				consecutiveUnknownToolCount += 1;
				if (consecutiveUnknownToolCount >= UNKNOWN_TOOL_NUDGE_THRESHOLD) {
					const badName = match[1];
					const nudge =
						`[loop guard] ${consecutiveUnknownToolCount} consecutive unknown-tool error(s) ` +
						`(latest: \`${badName}\`). Call tools by their exact bare name without dotted ` +
						`prefixes or duplicated names (e.g. read, edit, write, bash, grep, find, ls).`;
					const content = [...event.content, { type: "text" as const, text: `\n${nudge}` }];
					return event.structuredContent !== undefined
						? { content, structuredContent: event.structuredContent }
						: { content };
				}
				return undefined;
			}
		}
		consecutiveUnknownToolCount = 0;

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
		const content = [...event.content, { type: "text" as const, text: `\n${nudge}` }];
		return event.structuredContent !== undefined
			? { content, structuredContent: event.structuredContent }
			: { content };
	});
}
