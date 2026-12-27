import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

export const POLICY_FILENAME = "harness-policy.json";
export const SUPPORTED_SCHEMA_VERSIONS = new Set([1]);

export type PolicyLoadKind = "ok" | "absent" | "malformed" | "unsupported_version";

export interface PolicyLoadResult {
	kind: PolicyLoadKind;
	policy: Record<string, unknown> | undefined;
	sha256: string | undefined;
	error: string | undefined;
	path: string;
}

export function loadPolicy(cwd: string, explicitPath?: string): PolicyLoadResult {
	const path = explicitPath ? resolve(explicitPath) : join(cwd, POLICY_FILENAME);
	let raw: string;
	try {
		raw = readFileSync(path, "utf8");
	} catch (err) {
		const code = (err as NodeJS.ErrnoException).code;
		return {
			kind: code === "ENOENT" ? "absent" : "malformed",
			policy: undefined,
			sha256: undefined,
			error: code === "ENOENT" ? "no policy file present" : `unreadable: ${describe(err)}`,
			path,
		};
	}
	const sha256 = createHash("sha256").update(raw, "utf8").digest("hex");
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch (err) {
		return {
			kind: "malformed",
			policy: undefined,
			sha256,
			error: `invalid JSON: ${describe(err)}`,
			path,
		};
	}
	if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
		return {
			kind: "malformed",
			policy: undefined,
			sha256,
			error: "policy must be a JSON object",
			path,
		};
	}
	const record = parsed as Record<string, unknown>;
	if (record.schema_version !== undefined) {
		if (
			typeof record.schema_version !== "number" ||
			!Number.isInteger(record.schema_version) ||
			!SUPPORTED_SCHEMA_VERSIONS.has(record.schema_version)
		) {
			return {
				kind: "unsupported_version",
				policy: undefined,
				sha256,
				error: `unsupported schema_version: ${String(record.schema_version)} (supported: ${[...SUPPORTED_SCHEMA_VERSIONS].join(", ")})`,
				path,
			};
		}
	}
	return { kind: "ok", policy: record, sha256, error: undefined, path };
}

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
