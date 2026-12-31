import { describe, expect, it } from "vitest";
import { boardLayoutForWidth, hopStyle, tileCoordinate, warpStyle } from "./geometry";

describe("adaptive flight geometry", () => {
	it("keeps the tablet perimeter and reserves serpentine reflow for phones", () => {
		expect(boardLayoutForWidth(768)).toBe("perimeter");
		expect(boardLayoutForWidth(390)).toBe("serpentine");
	});

	it("uses the rendered serpentine coordinates for phone hops", () => {
		expect(tileCoordinate(3, "serpentine")).toEqual({ column: 3, row: 0 });
		expect(tileCoordinate(4, "serpentine")).toEqual({ column: 3, row: 1 });
		expect(hopStyle(3, 4, "serpentine")).toBe("--hop-x:0px;--hop-y:-18px;");
		expect(hopStyle(4, 3, "serpentine")).toBe("--hop-x:0px;--hop-y:18px;");
	});

	it("keeps horizontal perimeter hops level instead of forcing a vertical heading", () => {
		expect(hopStyle(3, 4)).toBe("--hop-x:18px;--hop-y:0px;");
	});

	it("points cross-board warp vectors from the entry to the paired exit", () => {
		expect(warpStyle(7, 21)).toBe("--warp-x:87.5vw;--warp-y:-87.5vh;");
		expect(warpStyle(21, 7)).toBe("--warp-x:-87.5vw;--warp-y:87.5vh;");
	});
});
