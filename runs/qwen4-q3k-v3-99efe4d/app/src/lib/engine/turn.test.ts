import { describe, expect, it } from "vitest";
import type { GameEvent } from "./events";
import { createGame } from "./game";
import { resolveRoll } from "./turn";
import type { GameState, UpgradeLevel } from "./types";

/**
 * resolveRoll regressions — REV-1 (M4 round 1): the Earth Mission Grant is a
 * property of the MOVE, measured right after `rollDiceAndMove`. Diffing credits
 * after the full resolution recorded the NET (grant − rent) whenever a roll
 * both crossed Earth and landed on rent — e.g. 180 or −40 instead of 200.
 */

/** Deterministic rng honoring the engine's contract: face = 1 + floor(rng*6). */
function faceRng(...faces: readonly number[]): () => number {
	let i = 0;
	return () => {
		const face = faces[i++] ?? 1;
		return (face - 1) / 6 + 1 / 12;
	};
}

/** 2-player match, P0 one tile short of lapping Earth, P1 owning Venus (2). */
function seeded(upgrades: UpgradeLevel): GameState {
	const state = createGame(2, { dealRng: faceRng(1, 1, 1, 1) });
	return {
		...state,
		players: state.players.map((p, i) => (i === 0 ? { ...p, position: 25 } : p)),
		ownership: { ...state.ownership, 2: { ownerId: 1, upgrades, mortgaged: false } },
	};
}

type RentPaid = Extract<GameEvent, { kind: "rent-paid" }>;

describe("resolveRoll grant accounting (REV-1)", () => {
	it("keeps the full Earth grant when rent is charged on the same landing", () => {
		// P0 at 25 rolls 2+3: crosses Earth (+200) and lands on bare Venus (2),
		// owned by P1 → rent 6. The grant must stay 200, not 194.
		const resolved = resolveRoll(seeded(0), { dice: faceRng(2, 3) });
		expect(resolved.grant).toBe(200);
		expect(resolved.state.players[0].credits).toBe(1500 + 200 - 6);
		const rent = resolved.events.find((e): e is RentPaid => e.kind === "rent-paid");
		expect(rent?.amount).toBe(6);
		expect(resolved.prompt).toBeNull(); // P1's planet: no buy/upgrade prompt
	});

	it("keeps the grant intact when rent exceeds it (the SFX-gate case)", () => {
		// Starbase Venus rents 240 > the 200 grant: net credits fall below the
		// start, but the award is still 200 — a credits diff would record −40
		// and silence the log line and the credits chime.
		const resolved = resolveRoll(seeded("starbase"), { dice: faceRng(2, 3) });
		expect(resolved.grant).toBe(200);
		expect(resolved.state.players[0].credits).toBe(1500 + 200 - 240);
		expect(resolved.state.players[0].credits).toBeLessThan(1500);
	});

	it("reports a zero grant when the roll does not cross Earth", () => {
		const state = createGame(2, { dealRng: faceRng(1, 1, 1, 1) });
		const resolved = resolveRoll(state, { dice: faceRng(1, 2) });
		expect(resolved.grant).toBe(0);
	});
});
