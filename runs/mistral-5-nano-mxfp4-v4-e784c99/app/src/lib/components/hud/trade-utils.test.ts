import { describe, expect, it } from "vitest";
import { creditEntryError } from "./trade-utils";

describe("trade credit input validation", () => {
	it("rejects negative, fractional, and unsafe entries before offer sanitization", () => {
		expect(creditEntryError(-10, 20)).not.toBeNull();
		expect(creditEntryError(0, 1.5)).not.toBeNull();
		expect(creditEntryError(Number.MAX_SAFE_INTEGER + 1, 0)).not.toBeNull();
	});

	it("accepts zero and safe nonnegative integer entries", () => {
		expect(creditEntryError(0, 20)).toBeNull();
	});
});
