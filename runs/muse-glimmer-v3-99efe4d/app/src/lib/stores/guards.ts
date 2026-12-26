/** Small unknown-narrowing guards shared by persistence parsers. */

export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isInt(value: unknown, min: number, max?: number): value is number {
	return (
		typeof value === "number" &&
		Number.isInteger(value) &&
		value >= min &&
		(max === undefined || value <= max)
	);
}

export function isBool(value: unknown): value is boolean {
	return typeof value === "boolean";
}
