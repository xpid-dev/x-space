import { describe, expect, it, vi } from "vitest";
import { ACTIVITY_LIMIT } from "$lib/engine/rules";
import { randomDice } from "./dice";
import { GameController } from "./game.svelte";
import { invalidateGame, loadGame, type StorageLike, saveGame } from "./persistence";
import { createScenario, parseScenario } from "./scenarios";
import { TradingController } from "./trading-controller";

describe("game controller economy actions", () => {
	it("keeps auction input retryable after a validation error", () => {
		const controller = new GameController("?rolls=1,1,2,2");
		const trading = new TradingController(controller);
		controller.start(3);
		controller.roll();
		controller.pass();
		trading.bid(20);
		trading.bid(20);
		expect(controller.error).toBeNull();
		expect(controller.inputError).toContain("Bid must be an integer");
		expect(controller.canHumanAct()).toBe(true);
		trading.bid(30);
		trading.drop();
		expect(controller.state?.phase.status).toBe("awaiting-end");
		expect(controller.inputError).toBeNull();
		expect(controller.error).toBeNull();
	});

	it("keeps trade input retryable after an over-balance offer", () => {
		const controller = new GameController("?rolls=1,1,2,2");
		const trading = new TradingController(controller);
		controller.start(2);
		const offer = (credits: number) => ({
			proposerId: 0,
			recipientId: 1,
			proposerSide: { credits, spaceIndexes: [], escapeThrusters: 0 },
			recipientSide: { credits: 0, spaceIndexes: [], escapeThrusters: 0 },
		});
		trading.propose(offer(9999));
		expect(controller.state?.phase.status).toBe("awaiting-roll");
		expect(controller.error).toBeNull();
		expect(controller.inputError).toContain("exceeds the giver's resources");
		expect(controller.canRoll).toBe(true);
		trading.propose(offer(100));
		expect(controller.state?.phase.status).toBe("trade");
		expect(controller.inputError).toBeNull();
		trading.accept();
		expect(controller.state?.phase.status).toBe("awaiting-roll");
		expect(controller.state?.players[0].credits).toBe(1400);
		expect(controller.state?.players[1].credits).toBe(1600);
	});

	it("uses random dice by default in the live controller", () => {
		const random = vi.spyOn(Math, "random").mockReturnValue(0.99);
		try {
			expect(randomDice()).toEqual([6, 6]);
			const controller = new GameController();
			controller.start(2);
			controller.roll();
			expect(controller.activity.join(" ")).toContain("rolled 6 + 6");
		} finally {
			random.mockRestore();
		}
	});

	it("dispatches Buy and automatic rent while preserving the strict dice queue", () => {
		const controller = new GameController("?rolls=1,1,1,1", () => [6, 6]);
		controller.start(2);
		controller.roll();
		expect(controller.state?.phase.status).toBe("purchase");
		controller.buy();
		expect(controller.state?.assets.find((asset) => asset.spaceIndex === 2)?.ownerId).toBe(0);
		expect(controller.state?.players[0].credits).toBe(1440);
		controller.endTurn();
		controller.roll();
		expect(controller.state?.players[1].credits).toBe(1496);
		expect(controller.state?.players[0].credits).toBe(1444);
		expect(controller.activity[0]).toContain("paid 4 CR to Player 1");
	});

	it("parses typed scenarios and opens liquidation deterministically", () => {
		expect(parseScenario("rent")).toBe("rent");
		expect(parseScenario("bankruptcy")).toBe("bankruptcy");
		expect(parseScenario("not-a-scenario")).toBeNull();
		const controller = new GameController("?scenario=bankruptcy&rolls=1,1");
		controller.start(2);
		controller.roll();
		expect(controller.state?.phase.status).toBe("liquidation");
		controller.bankrupt();
		expect(controller.state?.phase.status).toBe("victory");
	});

	it("keeps activity bounded during a long deterministic game", () => {
		const controller = new GameController(
			"",
			() => [1, 1],
			() => 0.5,
		);
		const trading = new TradingController(controller);
		controller.start(2);
		let cardResolutions = 0;
		for (let turn = 0; turn < 60; turn += 1) {
			expect(controller.state?.phase.status).toBe("awaiting-roll");
			controller.roll();
			expect(controller.error).toBeNull();
			let resolutions = 0;
			while (
				controller.state?.phase.status !== "awaiting-end" &&
				controller.state?.phase.status !== "black-hole-payment"
			) {
				switch (controller.state?.phase.status) {
					case "auction":
						trading.drop();
						break;
					case "trade":
						trading.decline();
						break;
					case "purchase":
						controller.pass();
						break;
					case "upgrade":
						controller.skipUpgrade();
						break;
					case "card":
						controller.resolveCard();
						cardResolutions += 1;
						break;
					case "liquidation":
						controller.payDebt();
						break;
					case "takeover":
						controller.passTakeover();
						break;
					case "awaiting-roll":
					case "victory":
					case undefined:
						throw new Error(`Unexpected phase: ${String(controller.state?.phase.status)}`);
				}
				expect(controller.error).toBeNull();
				resolutions += 1;
				expect(resolutions).toBeLessThanOrEqual(4);
			}
			controller.endTurn();
		}
		expect(cardResolutions).toBeGreaterThan(0);
		expect(controller.state?.phase.status).toBe("awaiting-roll");
		expect(controller.state?.currentPlayerIndex).toBe(0);
		expect(controller.activity.length).toBeLessThanOrEqual(ACTIVITY_LIMIT);
	});

	it("forwards the preferred card when Escape Thrusters lands on a card space", () => {
		const controller = new GameController(
			"?scenario=escape&cards=solar-wind",
			() => [1, 3],
			() => 0,
		);
		controller.start(2);
		const state = controller.state;
		if (!state) throw new Error("Expected a started game");
		const cosmic = state.decks["cosmic-anomaly"];
		const remaining = [...cosmic.draw, ...cosmic.discard].filter(
			(card) => card !== "ion-storm" && card !== "solar-wind",
		);
		controller.state = {
			...state,
			decks: {
				...state.decks,
				"cosmic-anomaly": {
					draw: ["ion-storm", "solar-wind", ...remaining],
					discard: [],
					nextDrawId: cosmic.nextDrawId,
				},
			},
		};
		controller.roll();
		expect(controller.state?.phase.status).toBe("black-hole-payment");
		controller.useThrusters();
		expect(controller.error).toBeNull();
		expect(controller.state?.phase).toMatchObject({
			status: "card",
			cardId: "solar-wind",
			spaceIndex: 18,
		});
	});

	it("skips a held preferred card on an ordinary draw without consuming it", () => {
		const controller = new GameController(
			"?scenario=escape&cards=escape-thrusters",
			() => [5, 6],
			() => 0,
		);
		controller.start(2);
		controller.roll();
		expect(controller.state?.phase.status).toBe("black-hole-payment");
		controller.payFuel();
		expect(controller.error).toBeNull();
		expect(controller.state?.phase.status).toBe("card");
		expect(controller.session().cards).toEqual(["escape-thrusters"]);
	});

	it("keeps a held preference queued when another player draws", () => {
		const controller = new GameController(
			"?scenario=escape&cards=escape-thrusters",
			() => [5, 6],
			() => 0,
		);
		controller.start(2);
		controller.roll();
		controller.endTurn();
		expect(controller.state?.currentPlayerIndex).toBe(1);
		controller.roll();
		expect(controller.error).toBeNull();
		expect(controller.state?.phase.status).toBe("card");
		expect(controller.session().cards).toEqual(["escape-thrusters"]);
	});

	it("consumes a held Escape Thrusters preference when thrusters return it", () => {
		const controller = new GameController(
			"?scenario=escape&cards=escape-thrusters",
			() => [5, 6],
			() => 0,
		);
		controller.start(2);
		controller.roll();
		const payment = controller.state;
		if (!payment) throw new Error("Expected a trapped payment phase");
		const deck = payment.decks["subspace-transmission"];
		controller.state = {
			...payment,
			decks: {
				...payment.decks,
				"subspace-transmission": {
					draw: [],
					discard: deck.draw.filter((card) => card !== "escape-thrusters"),
					nextDrawId: deck.nextDrawId,
				},
			},
		};
		controller.useThrusters();
		expect(controller.error).toBeNull();
		expect(controller.state?.phase).toMatchObject({ status: "card", cardId: "escape-thrusters" });
		expect(controller.session().cards).toEqual([]);
	});

	it("creates scenario fixtures through the same GameState contract", () => {
		const state = createScenario("starbase", 2);
		expect(state.assets.find((asset) => asset.spaceIndex === 1)?.tier).toBe(3);
		expect(state.assets.find((asset) => asset.spaceIndex === 2)?.ownerId).toBe(0);
	});

	it("does not consume a strict die or emit a transition when the engine rejects a roll", () => {
		const controller = new GameController("?rolls=1,1");
		controller.start(2);
		const state = controller.state;
		if (!state) throw new Error("Expected a started game");
		let transitions = 0;
		controller.onTransition = () => {
			transitions += 1;
		};
		controller.state = {
			...state,
			players: state.players.map((player) =>
				player.id === 0 ? { ...player, position: 28 } : player,
			),
		};
		controller.roll();
		expect(controller.error).toContain("outside the board");
		expect(controller.session().dice?.queue).toEqual([[1, 1]]);
		expect(transitions).toBe(0);
	});

	it("rolls back state, queues, and activity when a transition listener fails", () => {
		const controller = new GameController("?rolls=1,1,2,2");
		controller.start(2);
		const state = controller.state;
		const session = controller.session();
		const activity = [...controller.activity];
		if (!state) throw new Error("Expected a started game");
		controller.onTransition = () => {
			throw new Error("listener failed");
		};
		controller.roll();
		expect(controller.state).toEqual(state);
		expect(controller.session()).toEqual(session);
		expect(controller.activity).toEqual(activity);
		expect(controller.error).toContain("listener failed");
	});

	it("persists before running committed-transition listeners", () => {
		const controller = new GameController("?rolls=1,1,2,2");
		controller.start(2);
		const events: string[] = [];
		controller.onPersist = () => {
			events.push("persist");
			return true;
		};
		controller.onTransition = () => {
			events.push("transition");
		};
		controller.roll();
		expect(events).toEqual(["persist", "transition"]);
		expect(controller.error).toBeNull();
	});

	it("restores previous persistence when a save listener fails after writing", () => {
		const controller = new GameController("?rolls=1,1,2,2");
		controller.start(2);
		const previous = controller.state;
		const previousSession = controller.session();
		const activity = [...controller.activity];
		const events: string[] = [];
		if (!previous) throw new Error("Expected a started game");
		const values = new Map<string, string>();
		const storage: StorageLike = {
			getItem: (key) => values.get(key) ?? null,
			setItem: (key, value) => {
				values.set(key, value);
			},
			removeItem: (key) => {
				values.delete(key);
			},
		};
		expect(saveGame(previous, previousSession, storage)).toBe(true);
		controller.onPersist = (transition, session) => {
			events.push("persist");
			saveGame(transition.next, session, storage);
			throw new Error("persistence listener failed");
		};
		controller.onPersistRollback = (transition, session) => {
			events.push("rollback");
			if (!transition.previous) return invalidateGame(storage);
			return saveGame(transition.previous, session, storage) || invalidateGame(storage);
		};
		controller.onTransition = () => {
			events.push("transition");
		};
		controller.roll();
		expect(events).toEqual(["persist", "rollback"]);
		expect(controller.state).toEqual(previous);
		expect(controller.session()).toEqual(previousSession);
		expect(controller.activity).toEqual(activity);
		expect(controller.error).toContain("persistence listener failed");
		const loaded = loadGame(storage);
		expect(loaded.status).toBe("ready");
		if (loaded.status === "ready") expect(loaded.save.state).toEqual(previous);
	});

	it("rolls back controller state without notifying listeners when persistence returns false", () => {
		const controller = new GameController("?rolls=1,1,2,2");
		controller.start(2);
		const previous = controller.state;
		const previousSession = controller.session();
		const activity = [...controller.activity];
		if (!previous) throw new Error("Expected a started game");
		const events: string[] = [];
		controller.onPersist = () => {
			events.push("persist");
			return false;
		};
		controller.onPersistRollback = () => {
			events.push("rollback");
			return true;
		};
		controller.onTransition = () => {
			events.push("transition");
		};
		controller.roll();
		expect(events).toEqual(["persist", "rollback"]);
		expect(controller.state).toEqual(previous);
		expect(controller.session()).toEqual(previousSession);
		expect(controller.activity).toEqual(activity);
		expect(controller.error).toContain("Game persistence failed");
	});

	it("restores and locks the previous transition when rollback also fails", () => {
		const controller = new GameController("?rolls=1,1,2,2");
		controller.start(2);
		const previous = controller.state;
		const previousSession = controller.session();
		const activity = [...controller.activity];
		if (!previous) throw new Error("Expected a started game");
		controller.onPersist = () => {
			throw new Error("save failed");
		};
		controller.onPersistRollback = () => {
			throw new Error("rollback failed");
		};
		controller.roll();
		expect(controller.state).toEqual(previous);
		expect(controller.session()).toEqual(previousSession);
		expect(controller.activity).toEqual(activity);
		expect(controller.screen).toBe("board");
		expect(controller.error).toContain("rollback both failed");
		controller.onPersist = () => true;
		controller.onPersistRollback = () => true;
		controller.onTransition = () => undefined;
		controller.roll();
		expect(controller.state).toEqual(previous);
		expect(controller.session()).toEqual(previousSession);
		expect(controller.activity).toEqual(activity);
		expect(controller.error).toContain("rollback both failed");
	});

	it("keeps card-only metadata and treats missing session queues as empty", () => {
		const cardOnly = new GameController("?cards=solar-wind");
		cardOnly.start(2);
		expect(cardOnly.session().dice).toEqual({ queue: [], strict: false });
		expect(cardOnly.session().cards).toEqual(["solar-wind"]);
		const state = cardOnly.state;
		if (!state) throw new Error("Expected a started game");
		const restored = new GameController("?rolls=1,1&cards=solar-wind");
		restored.restore(state, { activity: [] });
		expect(restored.session().dice).toEqual({ queue: [], strict: false });
		expect(restored.session().cards).toBeUndefined();
	});

	it("restores a pending card and does not replay consumed dice or cards", () => {
		const search = "?scenario=repeat-card&rolls=1,1,2,2&cards=solar-wind";
		const first = new GameController(
			search,
			() => [6, 6],
			() => 0.5,
		);
		first.start(2);
		first.roll();
		expect(first.state?.phase).toMatchObject({ status: "card", cardId: "solar-wind" });
		const state = first.state;
		if (!state) throw new Error("Expected a pending card");
		const session = first.session();
		expect(session.dice?.queue).toEqual([[2, 2]]);
		expect(session.cards).toEqual([]);

		const restored = new GameController(
			search,
			() => [6, 6],
			() => 0.5,
		);
		restored.restore(state, session);
		expect(restored.state).toEqual(state);
		expect(restored.activity).toEqual(first.activity);
		restored.resolveCard();
		restored.endTurn();
		restored.roll();
		expect(restored.error).toBeNull();
		expect(restored.state?.phase.status).toBe("purchase");
		expect(restored.session().dice?.queue).toEqual([]);
		expect(restored.session().cards).toEqual([]);
	});
});
