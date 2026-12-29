import { describe, expect, it } from "vitest";
import { type AiAction, chooseAiAction } from "./ai";
import { bidAuction, dropAuction } from "./auction";
import {
	acceptTrade,
	buildUpgrade,
	buyProperty,
	buyTakeover,
	cancelUpgrade,
	createGame,
	declareBankruptcy,
	declineTrade,
	endTurn,
	mortgageProperty,
	passPurchase,
	passTakeover,
	payDebt,
	payFuelAndEscape,
	resolveCard,
	rollDiceAndMove,
	sellUpgrade,
	skipUpgrade,
	useEscapeThrusters,
} from "./game";
import { BLACK_HOLE_INDEX, BLACK_HOLE_MAX_TURNS, FUEL_COST, STARTING_CREDITS } from "./rules";
import type { AiProfile, AssetTier, GameState } from "./types";
import { assertGameState } from "./validation";

function aiGame(profile: AiProfile = "conservative", hostileTakeover = false): GameState {
	return createGame(2, {
		players: [
			{ name: "AI", color: "cyan", icon: "rocket", controller: "ai", aiProfile: profile },
			{ name: "Human", color: "amber", icon: "satellite", controller: "human" },
		],
		modifiers: { hostileTakeover },
	});
}

function at(
	state: GameState,
	position: number,
	credits = STARTING_CREDITS,
	blackHoleTurns = 0,
): GameState {
	const trapped = position === BLACK_HOLE_INDEX;
	return {
		...state,
		players: state.players.map((player) =>
			player.id === 0
				? {
						...player,
						position,
						credits,
						inBlackHole: trapped,
						blackHoleTurns: trapped ? blackHoleTurns : 0,
					}
				: player,
		),
	};
}

function own(
	state: GameState,
	spaceIndex: number,
	ownerId: number,
	tier: AssetTier = 0,
): GameState {
	return {
		...state,
		assets: state.assets.map((asset) =>
			asset.spaceIndex === spaceIndex ? { ...asset, ownerId, tier, mortgaged: false } : asset,
		),
	};
}

function withHeldEscapeThrusters(state: GameState): GameState {
	const deck = state.decks["subspace-transmission"];
	return {
		...state,
		players: state.players.map((player) =>
			player.id === 0
				? { ...player, heldCards: [...player.heldCards, "escape-thrusters"] }
				: player,
		),
		decks: {
			...state.decks,
			"subspace-transmission": {
				...deck,
				draw: deck.draw.filter((cardId) => cardId !== "escape-thrusters"),
				discard: deck.discard.filter((cardId) => cardId !== "escape-thrusters"),
			},
		},
	};
}

function applyAiAction(state: GameState, action: AiAction): GameState {
	let next: GameState;
	switch (action.kind) {
		case "roll":
			next = rollDiceAndMove(state, action.dice);
			break;
		case "end-turn":
		case "decline-fuel":
			next = endTurn(state);
			break;
		case "buy":
			next = buyProperty(state);
			break;
		case "pass":
			next = passPurchase(state);
			break;
		case "build":
			next = buildUpgrade(state);
			break;
		case "skip-upgrade":
			next = skipUpgrade(state);
			break;
		case "pay-fuel":
			next = payFuelAndEscape(state);
			break;
		case "use-thrusters":
			next = useEscapeThrusters(state);
			break;
		case "resolve-card":
			next = resolveCard(state, action.keep);
			break;
		case "buy-takeover":
			next = buyTakeover(state);
			break;
		case "pass-takeover":
			next = passTakeover(state);
			break;
		case "pay-debt":
			next = payDebt(state);
			break;
		case "sell":
			next = sellUpgrade(state, action.spaceIndex);
			break;
		case "mortgage":
			next = mortgageProperty(state, action.spaceIndex);
			break;
		case "cancel-upgrade":
			next = cancelUpgrade(state);
			break;
		case "bankrupt":
			next = declareBankruptcy(state);
			break;
		case "auction-bid":
			next = bidAuction(state, action.amount);
			break;
		case "auction-drop":
			next = dropAuction(state);
			break;
		case "accept-trade":
			next = acceptTrade(state);
			break;
		case "decline-trade":
			next = declineTrade(state);
			break;
		default: {
			const _exhaustive: never = action;
			throw new RangeError(`Unknown AI action: ${String(_exhaustive)}`);
		}
	}
	assertGameState(next);
	return next;
}

function expectDecision(state: GameState, expected: AiAction): GameState {
	assertGameState(state);
	const action = chooseAiAction(state);
	expect(action).toEqual(expected);
	if (!action) throw new Error("Expected an AI action");
	return applyAiAction(state, action);
}

function purchaseState(profile: AiProfile, credits = 100): GameState {
	return rollDiceAndMove(at(aiGame(profile), 0, credits), [1, 1]);
}

function takeoverState(profile: AiProfile): GameState {
	let state = aiGame(profile, true);
	state = own(state, 1, 0);
	state = own(state, 2, 1);
	return rollDiceAndMove(at(state, 0, 120), [1, 1]);
}

function upgradeState(profile: AiProfile, credits: number): GameState {
	const state = own(aiGame(profile), 2, 0);
	return rollDiceAndMove(at(state, 0, credits), [1, 1]);
}

function cardState(profile: AiProfile): GameState {
	return rollDiceAndMove(at(aiGame(profile), 9), [1, 1], () => 0, "escape-thrusters");
}

function blackHolePaymentState(
	profile: AiProfile,
	credits: number,
	blackHoleTurns = 1,
	thrusters = false,
): GameState {
	let state = at(aiGame(profile), BLACK_HOLE_INDEX, credits, blackHoleTurns);
	if (thrusters) state = withHeldEscapeThrusters(state);
	return rollDiceAndMove(state, [1, 2]);
}

function rentLiquidation(state: GameState): GameState {
	return rollDiceAndMove(at(own(state, 2, 1), 0, 0), [1, 1]);
}

function upgradeLiquidation(): GameState {
	const state = at(own(aiGame(), 2, 0, 1), 0, 0);
	return buildUpgrade(rollDiceAndMove(state, [1, 1]));
}

function autoPayFailedState(): GameState {
	return rollDiceAndMove(at(aiGame(), BLACK_HOLE_INDEX, 0, BLACK_HOLE_MAX_TURNS - 1), [1, 2]);
}

function victoryState(): GameState {
	const victory = declareBankruptcy(rentLiquidation(aiGame()));
	assertGameState(victory);
	return victory;
}

describe("deterministic AI policies", () => {
	it("uses injected dice and deterministic RNG without touching the DOM", () => {
		const state = aiGame();
		assertGameState(state);
		expect(chooseAiAction(state, () => 0, undefined, [6, 6])).toEqual({
			kind: "roll",
			dice: [6, 6],
		});
		expect(chooseAiAction(state, () => 0.99)).toEqual({ kind: "roll", dice: [6, 6] });
		expect(chooseAiAction(state, () => 0)).toEqual({ kind: "roll", dice: [1, 1] });
	});

	it("diverges on reserve policy for purchases", () => {
		expectDecision(purchaseState("conservative"), { kind: "pass" });
		const bought = expectDecision(purchaseState("aggressive"), { kind: "buy" });
		expect(bought.players[0].credits).toBe(40);
	});

	it("respects strategic reserves for pair-completing takeovers", () => {
		expectDecision(takeoverState("conservative"), { kind: "pass-takeover" });
		const bought = expectDecision(takeoverState("aggressive"), { kind: "buy-takeover" });
		expect(bought.assets.find((asset) => asset.spaceIndex === 2)?.ownerId).toBe(0);
	});

	it("handles fuel, thrusters, declining, and final escapes", () => {
		expectDecision(blackHolePaymentState("conservative", FUEL_COST), { kind: "pay-fuel" });
		expectDecision(blackHolePaymentState("conservative", 0), { kind: "decline-fuel" });
		expectDecision(blackHolePaymentState("conservative", 0, 1, true), {
			kind: "use-thrusters",
		});
		expectDecision(blackHolePaymentState("conservative", 0, BLACK_HOLE_MAX_TURNS - 1, true), {
			kind: "use-thrusters",
		});
	});

	it("resolves keepable cards by profile and ends auto-pay-failed turns", () => {
		expectDecision(cardState("conservative"), { kind: "resolve-card", keep: true });
		expectDecision(cardState("aggressive"), { kind: "resolve-card", keep: false });
		expectDecision(autoPayFailedState(), { kind: "end-turn" });
	});

	it("chooses build and skip-upgrade from the upgrade reserve policy", () => {
		expectDecision(upgradeState("conservative", 1000), { kind: "build" });
		expectDecision(upgradeState("conservative", 0), { kind: "skip-upgrade" });
		expectDecision(upgradeState("aggressive", 30), { kind: "build" });
	});

	it("chooses every liquidation resolution deterministically", () => {
		const afterSale = expectDecision(rentLiquidation(own(aiGame(), 5, 0, 1)), {
			kind: "sell",
			spaceIndex: 5,
		});
		expectDecision(afterSale, { kind: "pay-debt" });
		const afterMortgage = expectDecision(rentLiquidation(own(aiGame(), 6, 0)), {
			kind: "mortgage",
			spaceIndex: 6,
		});
		expectDecision(afterMortgage, { kind: "pay-debt" });
		expectDecision(rentLiquidation(aiGame()), { kind: "bankrupt" });
		expectDecision(upgradeLiquidation(), { kind: "cancel-upgrade" });
	});

	it("returns no action after victory", () => {
		const victory = victoryState();
		expect(victory.phase).toEqual({ status: "victory", winnerId: 1, reason: "elimination" });
		expect(chooseAiAction(victory)).toBeNull();
	});
});
