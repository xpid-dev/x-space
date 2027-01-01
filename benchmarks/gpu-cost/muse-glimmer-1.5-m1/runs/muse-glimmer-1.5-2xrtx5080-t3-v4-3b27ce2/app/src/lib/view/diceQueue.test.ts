import { describe, expect, it } from "vitest";
import { parseDiceQueue } from "./diceQueue";

describe("parseDiceQueue", () => {
	it("parses groups in order", () => {
		expect(parseDiceQueue("?dice=1,1;2,3")).toEqual([1, 1, 2, 3]);
	});
	it("returns [] without the param", () => {
		expect(parseDiceQueue("")).toEqual([]);
		expect(parseDiceQueue("?other=1")).toEqual([]);
	});
	it("drops invalid groups", () => {
		expect(parseDiceQueue("?dice=0,3;2,7;4,4")).toEqual([4, 4]);
	});
});
