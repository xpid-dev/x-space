/**
 * Benchmark loop guard extension.
 *
 * Prevents stalled sessions from burning unbounded turns repeating the exact
 * same deterministic tool call. Applies identically to every evaluated model.
 */
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const BLOCK_THRESHOLD = 5;
const TERMINATE_THRESHOLD = 8;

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

	pi.on("tool_call", (event) => {
		const signature = `${event.toolName}:${stableStringify(event.input)}`;
		if (signature === lastSignature) {
			consecutiveCount += 1;
		} else {
			lastSignature = signature;
			consecutiveCount = 1;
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

		return undefined;
	});
}
