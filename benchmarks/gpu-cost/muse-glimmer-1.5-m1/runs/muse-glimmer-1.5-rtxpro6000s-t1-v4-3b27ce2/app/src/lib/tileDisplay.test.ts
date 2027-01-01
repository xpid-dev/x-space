import { describe, expect, it } from "vitest";
import { SPACES } from "$lib/engine/board";
import type { Space } from "$lib/engine/types";
import { displayName, tileReadout } from "$lib/tileDisplay";

function spaceAt(index: number): Space {
	const space = SPACES[index];
	if (!space) throw new RangeError(`No space at index ${index}`);
	return space;
}

/**
 * Compact display names for all 28 tiles at 9px in a 47px content column.
 * Measured in Chakra Petch 600: Wormhole is 46px and fits, but every galaxy
 * name (51–58px) and Subspace Transmission's "Transmission" (66px) do not,
 * so galaxies use Messier designations and Subspace its deck word. This
 * explicit list is the regression pin: any new over-long name must be added
 * here with a fitting shortName.
 */
const COMPACT_NAMES = [
	"Earth",
	"Mercury",
	"Venus",
	"M31",
	"Cosmic Anomaly",
	"Mars",
	"Phobos",
	"Wormhole Alpha",
	"Ceres",
	"Vesta",
	"M51",
	"Subspace",
	"Jupiter",
	"Europa",
	"Black Hole",
	"Saturn",
	"Titan",
	"M104",
	"Cosmic Anomaly",
	"Uranus",
	"Neptune",
	"Wormhole Beta",
	"Pluto",
	"Eris",
	"M33",
	"Subspace",
	"Orbital Gateway",
	"The Moon",
] as const;

describe("compact tile display (narrow tiles)", () => {
	it("every compact readout fits 7 mono chars (≤42px at 10px)", () => {
		for (const space of SPACES) {
			expect(tileReadout(space, true).length, `tile ${space.index}`).toBeLessThanOrEqual(7);
		}
	});

	it("compact display names match the pinned fitting list", () => {
		expect(SPACES.map((space) => displayName(space, true))).toEqual([...COMPACT_NAMES]);
	});

	it("only the four galaxies and the two Subspace decks use a shortName", () => {
		expect(
			SPACES.filter((space) => (space as { shortName?: string }).shortName).map((s) => s.index),
		).toEqual([3, 10, 11, 17, 24, 25]);
	});

	it("non-compact display always uses the full name and readout", () => {
		for (const space of SPACES) {
			expect(displayName(space, false)).toBe(space.name);
		}
		expect(tileReadout(spaceAt(7), false)).toBe("WARP +14");
		expect(tileReadout(spaceAt(11), false)).toBe("DIVIDEND");
		expect(tileReadout(spaceAt(7), true)).toBe("WARP+14");
		expect(tileReadout(spaceAt(11), true)).toBe("PAYOUT");
	});
});
