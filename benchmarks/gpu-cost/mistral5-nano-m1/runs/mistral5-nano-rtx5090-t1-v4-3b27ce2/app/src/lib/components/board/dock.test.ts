import { describe, expect, it } from "vitest";
import { createGame } from "$lib/engine/game";
import { dockTokens } from "./dock";

describe("ship docking identity", () => {
	it("retains the departing fleet seat instead of reusing another ship slot", () => {
		const players = createGame(2).players;
		const remaining = dockTokens(players, 0, { "player-1": 1 });
		expect(remaining).toHaveLength(1);
		expect(remaining[0]?.player.id).toBe("player-2");
		expect(remaining[0]?.slot).toBe(1);
	});
});
