import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { getBoolean, getNumber, getSection, loadPolicy } from "./lib/policy.ts";
import { appendToolResultText, extractResultText } from "./lib/verification.ts";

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

		return appendToolResultText(event, TIMEOUT_HINT);
	});
}
