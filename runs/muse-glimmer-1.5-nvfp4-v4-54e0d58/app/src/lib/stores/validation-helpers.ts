/**
 * Type guards for untrusted storage boundaries (save validation /
 * migration). These live outside the pure engine: engine code must
 * never need to parse unknown values. Validators using these must
 * return null on malformed input, never throw.
 */
export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isInt(value: unknown): value is number {
	return typeof value === "number" && Number.isInteger(value);
}

export function isFiniteNumber(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value);
}
