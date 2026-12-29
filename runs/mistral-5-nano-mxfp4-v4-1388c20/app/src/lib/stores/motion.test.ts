import { describe, expect, it } from "vitest";
import { resolveCard } from "$lib/engine/card-actions";
import { at, drawAt } from "$lib/engine/card-test-utils";
import {
	createGame,
	passPurchase,
	payFuelAndEscape,
	rollDiceAndMove,
	useEscapeThrusters,
} from "$lib/engine/game";
import { resolveLanding, traceLanding } from "$lib/engine/movement";
import { EARTH_GRANT } from "$lib/engine/rules";
import type { GameState } from "$lib/engine/types";
import { createMovementPlan } from "./motion";
import { createScenario } from "./scenarios";

describe("committed movement traces", () => {
	it("uses the canonical landing trace for a wormhole and its Earth grant", () => {
		const player = at(createGame(2), 21).players[0];
		const landing = traceLanding(player);
		expect(landing.player).toEqual(resolveLanding(player));
		expect(landing.wormhole).toEqual({ from: 21, to: 7 });
		expect(landing.earthGrant).toBe(EARTH_GRANT);
	});
	it("traces each ring step and the Earth grant", () => {
		const previous = createGame(2);
		const next = rollDiceAndMove(previous, [6, 6]);
		const plan = createMovementPlan({ previous, next, action: "roll" });
		expect(plan?.destination).toBe(12);
		expect(plan?.events.filter((event) => event.type === "step")).toHaveLength(12);
	});

	it("traces a single wormhole warp and its Earth grant", () => {
		const previous = at(createGame(2), 19);
		const next = rollDiceAndMove(previous, [1, 1]);
		const plan = createMovementPlan({ previous, next, action: "roll" });
		expect(plan?.destination).toBe(7);
		expect(plan?.events.filter((event) => event.type === "wormhole")).toEqual([
			{ type: "wormhole", playerId: 0, from: 21, to: 7 },
		]);
		expect(plan?.events.filter((event) => event.type === "earth")).toHaveLength(1);
	});

	it("traps once on landing and not on a failed trapped roll", () => {
		const previous = at(createGame(2), 12);
		const landed = rollDiceAndMove(previous, [1, 1]);
		const plan = createMovementPlan({ previous, next: landed, action: "roll" });
		expect(plan?.events.filter((event) => event.type === "black-hole")).toHaveLength(1);
		const trapped = at(createGame(2), 14);
		const failed = rollDiceAndMove(trapped, [1, 2]);
		expect(createMovementPlan({ previous: trapped, next: failed, action: "roll" })).toBeNull();
	});

	it("awards Earth for a card move-to-zero without inventing a step", () => {
		const drawn = drawAt(createGame(2), "navigation-uplink");
		const next = resolveCard(drawn);
		const plan = createMovementPlan({ previous: drawn, next, action: "card" });
		expect(plan?.destination).toBe(0);
		expect(plan?.events.filter((event) => event.type === "step")).toHaveLength(24);
		expect(plan?.events.filter((event) => event.type === "earth")).toHaveLength(1);
	});

	it("traces card movement and a single card-driven wormhole", () => {
		const moving = drawAt(createGame(2), "warp-current");
		const moved = resolveCard(moving);
		const movePlan = createMovementPlan({ previous: moving, next: moved, action: "card" });
		expect(movePlan?.destination).toBe(11);
		expect(movePlan?.events.filter((event) => event.type === "step")).toHaveLength(7);
		const warping = drawAt(createGame(2), "warp-gate");
		const warped = resolveCard(warping);
		const warpPlan = createMovementPlan({ previous: warping, next: warped, action: "card" });
		expect(warpPlan?.destination).toBe(7);
		expect(warpPlan?.events.filter((event) => event.type === "wormhole")).toHaveLength(1);
		expect(warpPlan?.events.filter((event) => event.type === "earth")).toHaveLength(1);
	});

	it("traces fuel and thruster escapes without a trap effect", () => {
		const payment: GameState = {
			...createScenario("escape", 2),
			phase: { status: "black-hole-payment", dice: [1, 2] as const },
		};
		const paid = payFuelAndEscape(payment);
		const paidPlan = createMovementPlan({ previous: payment, next: paid, action: "fuel" });
		expect(paidPlan?.destination).toBe(17);
		expect(paidPlan?.events.filter((event) => event.type === "step")).toHaveLength(3);
		expect(paidPlan?.events.some((event) => event.type === "black-hole")).toBe(false);
		const escaped = useEscapeThrusters(payment);
		const escapePlan = createMovementPlan({
			previous: payment,
			next: escaped,
			action: "thrusters",
		});
		expect(escapePlan?.destination).toBe(17);
		expect(escapePlan?.events.filter((event) => event.type === "step")).toHaveLength(3);
		expect(escapePlan?.events.some((event) => event.type === "black-hole")).toBe(false);
	});

	it("does not trace rent-only transitions", () => {
		const previous = rollDiceAndMove(createGame(2), [1, 1]);
		const next = passPurchase(previous);
		expect(createMovementPlan({ previous, next, action: "pass" })).toBeNull();
	});

	it("does not trace credit-only transitions", () => {
		const previous = createGame(2);
		const next = rollDiceAndMove(previous, [1, 1]);
		const plan = createMovementPlan({ previous: next, next, action: "buy" });
		expect(plan).toBeNull();
	});
});
