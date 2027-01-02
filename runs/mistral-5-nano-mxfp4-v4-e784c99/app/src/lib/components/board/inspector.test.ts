import { describe, expect, it } from "vitest";
import { getSpace } from "$lib/engine/board";
import { rentFor } from "$lib/engine/economy";
import { createHoldings } from "$lib/engine/holdings";
import type { Holding, StructureTier } from "$lib/engine/types";
import { inspectorAssetValues, rentProgression } from "./inspector";

function property(ownerId: number, tier: StructureTier = 0): Holding {
	return { status: "owned", ownerId, kind: "property", tier, mortgaged: false };
}

describe("sector tactical dossier", () => {
	it("uses canonical rent configurations, marks the live tier, and hides max-tier upgrades", () => {
		const space = getSpace(2);
		if (space.kind !== "property") throw new Error("Expected Venus");
		let holdings = {
			...createHoldings(),
			1: property(0),
			2: property(0, 2),
		};
		const rows = rentProgression(space, holdings, 8);
		expect(rows.map((row) => row.label)).toEqual([
			"BASE",
			"OUTPOST 1",
			"OUTPOST 2",
			"OUTPOST 3",
			"STARBASE",
		]);
		expect(rows.map((row) => row.value)).toEqual([8, 40, 120, 360, 640]);
		expect(rows.map((row) => row.systemValue)).toEqual([16, 80, 240, 720, 1280]);
		expect(rows.find((row) => row.active)?.label).toBe("OUTPOST 2");
		expect(rentFor(holdings, 2, 8)).toBe(rows[2]?.systemValue);

		holdings = { ...holdings, 2: property(0, 4) };
		expect(inspectorAssetValues(space, holdings[2]).upgrade).toBeNull();
		expect(inspectorAssetValues(space).upgrade).toBe(30);

		const galaxy = getSpace(3);
		if (galaxy.kind !== "galaxy") throw new Error("Expected Andromeda");
		const galaxyHoldings = {
			...holdings,
			3: { status: "owned", ownerId: 0, kind: "galaxy", mortgaged: false } as const,
		};
		const galaxyRows = rentProgression(galaxy, galaxyHoldings, 1);
		expect(galaxyRows.map((row) => row.value)).toEqual([25, 50, 100, 200]);
		expect(galaxyRows.find((row) => row.active)?.label).toBe("1 GATE");
	});
});
