import { describe, expect, it } from "vitest";
import { type DispatchLogEntry, MAX_LOG_ENTRIES, prependLogEntry } from "./dispatchLog";

describe("prependLogEntry", () => {
	it("gives identical texts distinct ids so keyed rendering stays unique", () => {
		let log: readonly DispatchLogEntry[] = [];
		// Repeatable templates: same sector landed twice, same handoff twice.
		log = prependLogEntry(log, "LANDED ON SECTOR 05", 1);
		log = prependLogEntry(log, "HANDOFF -> Cassini-2", 2);
		log = prependLogEntry(log, "LANDED ON SECTOR 05", 3);
		log = prependLogEntry(log, "HANDOFF -> Cassini-2", 4);
		expect(log.map((e) => e.text)).toEqual([
			"HANDOFF -> Cassini-2",
			"LANDED ON SECTOR 05",
			"HANDOFF -> Cassini-2",
			"LANDED ON SECTOR 05",
		]);
		expect(new Set(log.map((e) => e.id)).size).toBe(log.length);
	});

	it("is newest-first, caps at 30, and does not mutate the input", () => {
		const before: DispatchLogEntry[] = [{ id: 1, text: "FIRST" }];
		let log: readonly DispatchLogEntry[] = before;
		for (let i = 2; i <= 35; i += 1) log = prependLogEntry(log, `LINE ${i}`, i);
		expect(log).toHaveLength(MAX_LOG_ENTRIES);
		expect(log[0]?.text).toBe("LINE 35");
		expect(log.at(-1)?.text).toBe("LINE 6");
		expect(before).toEqual([{ id: 1, text: "FIRST" }]);
	});
});
