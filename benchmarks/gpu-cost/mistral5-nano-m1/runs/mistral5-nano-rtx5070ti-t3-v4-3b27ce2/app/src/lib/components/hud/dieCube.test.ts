import { describe, expect, it } from "vitest";
import { DIE_FACES, dieRestTransform } from "./dieCube";

describe("physical die faces", () => {
	it("turns the matching 3 and 4 faces toward the viewer", () => {
		expect(DIE_FACES.find((face) => face.value === 3)?.transform).toContain("rotateY(90deg)");
		expect(DIE_FACES.find((face) => face.value === 4)?.transform).toContain("rotateY(-90deg)");
		expect(dieRestTransform(3)).toContain("rotateY(-90deg)");
		expect(dieRestTransform(4)).toContain("rotateY(90deg)");
	});

	it("provides a settled transform for every face and a safe empty state", () => {
		for (let value = 1; value <= 6; value += 1) {
			expect(dieRestTransform(value)).toBeTypeOf("string");
		}
		expect(dieRestTransform(null)).toBe(dieRestTransform(1));
	});
});
