/**
 * Bash guard — enforce default and maximum per-command timeouts on `bash` calls.
 *
 * Generic mechanism for Node/Bun/TS/JS projects, configured by the optional
 * `shell` section of `harness-policy.json` (docs/HARNESS-POLICY.md).
 *
 * Active by default even when `harness-policy.json` or `shell` is absent so
 * read-only roles and non-policy repositories still get hang protection
 * (disable explicitly with `"shell": { "enabled": false }`).
 */
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { getBoolean, getNumber, getSection, loadPolicy } from "./lib/policy.ts";

const DEFAULT_TIMEOUT_SECONDS = 600;
const DEFAULT_MAX_TIMEOUT_SECONDS = 1200;
const MIN_TIMEOUT_SECONDS = 10;
const TIMEOUT_ERROR_RE = /timed out after \d+ seconds?/i;
const TIMEOUT_HINT =
	"[harness shell] Command timed out. If a script spawned a background server " +
	"(e.g. a dev/preview server), detach it (detached: true), close inherited stdio " +
	"pipes, and kill its process group (-pid) before exiting.";

interface ShellConfig {
	enabled: boolean;
	defaultTimeoutSeconds: number;
	maxTimeoutSeconds: number;
}

function defaultConfig(): ShellConfig {
	return {
		enabled: true,
		defaultTimeoutSeconds: DEFAULT_TIMEOUT_SECONDS,
		maxTimeoutSeconds: DEFAULT_MAX_TIMEOUT_SECONDS,
	};
}

function extractResultText(content: unknown): string {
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

export default function (pi: ExtensionAPI) {
	let cached: ShellConfig | undefined;

	function getConfig(cwd: string): ShellConfig {
		if (cached) return cached;
		const { policy } = loadPolicy(cwd);
		const section = policy ? getSection(policy, "shell") : undefined;
		if (!section) {
			cached = defaultConfig();
			return cached;
		}
		const enabled = getBoolean(section, "enabled", true);
		const rawDefault = getNumber(section, "defaultTimeoutSeconds", DEFAULT_TIMEOUT_SECONDS);
		const defaultTimeoutSeconds = Math.max(MIN_TIMEOUT_SECONDS, Math.floor(rawDefault));
		const rawMax = getNumber(section, "maxTimeoutSeconds", DEFAULT_MAX_TIMEOUT_SECONDS);
		const maxTimeoutSeconds = Math.max(defaultTimeoutSeconds, Math.floor(rawMax));
		cached = { enabled, defaultTimeoutSeconds, maxTimeoutSeconds };
		return cached;
	}

	pi.on("session_start", () => {
		cached = undefined;
	});

	pi.on("tool_call", (event, ctx: ExtensionContext) => {
		if (event.toolName !== "bash") return undefined;
		const config = getConfig(ctx.cwd);
		if (!config.enabled) return undefined;

		const input = event.input as Record<string, unknown> | undefined;
		if (!input || typeof input !== "object") return undefined;

		const raw = input.timeout;
		if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) {
			input.timeout = config.defaultTimeoutSeconds;
		} else if (raw > config.maxTimeoutSeconds) {
			input.timeout = config.maxTimeoutSeconds;
		}
		return undefined;
	});

	pi.on("tool_result", (event, ctx: ExtensionContext) => {
		if (event.toolName !== "bash" || event.isError !== true) return undefined;
		const config = getConfig(ctx.cwd);
		if (!config.enabled) return undefined;

		const text = extractResultText(event.content);
		if (!TIMEOUT_ERROR_RE.test(text)) return undefined;

		const content = [...event.content, { type: "text" as const, text: `\n${TIMEOUT_HINT}` }];
		return event.structuredContent !== undefined
			? { content, structuredContent: event.structuredContent }
			: { content };
	});
}
