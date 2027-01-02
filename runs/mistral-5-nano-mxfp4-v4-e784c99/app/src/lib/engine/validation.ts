import type { SpaceIndex } from "./types";

/** Return a plain object view of an unknown value, excluding arrays and null. */
export function record(value: unknown): Record<string, unknown> | null {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
	return value as Record<string, unknown>;
}

export function isSpaceIndex(value: unknown): value is SpaceIndex {
	return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 27;
}

export function validId(value: unknown, ids: ReadonlySet<number>): value is number {
	return typeof value === "number" && ids.has(value);
}
