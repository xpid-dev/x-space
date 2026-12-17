/**
 * Shared policy loading for the harness extensions.
 *
 * The harness ships generic mechanisms; every project-specific value (check
 * commands, gate lists, globs, thresholds) arrives through one small policy
 * file the project supplies at its workspace root:
 *
 *     <workspace>/harness-policy.json
 *
 * Contract (docs/HARNESS-POLICY.md):
 *   - The harness reads the policy; it never writes it.
 *   - A missing, unreadable, or invalid policy disables the mechanisms that
 *     need it. The harness never guesses project values and never crashes a
 *     session over configuration.
 *   - Extensions load the policy once per session and cache it, so
 *     mid-session edits to the policy file cannot change enforcement.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const POLICY_FILENAME = "harness-policy.json";

export interface PolicyLoadResult {
	/** Parsed policy, or undefined when absent, unreadable, or invalid. */
	policy: Record<string, unknown> | undefined;
	/** Why the policy is unusable (absent, unreadable, invalid JSON, ...). */
	error: string | undefined;
	/** Absolute path consulted. */
	path: string;
}

/** Read and parse <cwd>/harness-policy.json. Never throws. */
export function loadPolicy(cwd: string): PolicyLoadResult {
	const path = join(cwd, POLICY_FILENAME);
	let raw: string;
	try {
		raw = readFileSync(path, "utf8");
	} catch (err) {
		const code = (err as NodeJS.ErrnoException).code;
		return {
			policy: undefined,
			error: code === "ENOENT" ? "no policy file present" : `unreadable: ${describe(err)}`,
			path,
		};
	}
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch (err) {
		return { policy: undefined, error: `invalid JSON: ${describe(err)}`, path };
	}
	if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
		return { policy: undefined, error: "policy must be a JSON object", path };
	}
	return { policy: parsed as Record<string, unknown>, error: undefined, path };
}

/** Return a top-level policy section as an object, or undefined. */
export function getSection(
	policy: Record<string, unknown>,
	name: string,
): Record<string, unknown> | undefined {
	const value = policy[name];
	if (value === null || typeof value !== "object" || Array.isArray(value)) return undefined;
	return value as Record<string, unknown>;
}

export function getString(
	section: Record<string, unknown> | undefined,
	key: string,
): string | undefined {
	const value = section?.[key];
	return typeof value === "string" && value.trim() !== "" ? value : undefined;
}

export function getNumber(
	section: Record<string, unknown> | undefined,
	key: string,
	fallback: number,
): number {
	const value = section?.[key];
	return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export function getBoolean(
	section: Record<string, unknown> | undefined,
	key: string,
	fallback: boolean,
): boolean {
	const value = section?.[key];
	return typeof value === "boolean" ? value : fallback;
}

export function getStringArray(
	section: Record<string, unknown> | undefined,
	key: string,
): string[] | undefined {
	const value = section?.[key];
	if (!Array.isArray(value)) return undefined;
	const strings = value.filter((v): v is string => typeof v === "string" && v.trim() !== "");
	return strings.length > 0 ? strings : undefined;
}

function describe(err: unknown): string {
	return err instanceof Error ? err.message : String(err);
}