import { describe, expect, it } from "vitest";
import { executeAction } from "./actions";
import { applyAiAction, chooseAiAction } from "./ai";
import { getSpace } from "./board";
import { createGame, DEFAULT_MODIFIERS, defaultPlayerSetup } from "./game";
import { validateGameState } from "./save";
import { decisionPlayer } from "./turn";
import type {
	ActionExecutionResult,
	AiAction,
	AiProfile,
	GameSetup,
	GameState,
	PlayerCount,
	SpeedModifiers,
	TradeAsset,
} from "./types";
import { PURCHASABLE_INDICES } from "./types";

/**
 * This is a hang watchdog measured in actions, not a round or turn cap. A match
 * may finish only through the engine's normal victory transition; exhausting
 * this many actions indicates a deadlock or an engine progression bug.
 */
const HANG_WATCHDOG_ACTIONS = 20_000;
const HUMAN_AUCTION_CEILING = 400;

function seededRandom(seed: number): () => number {
	let value = seed >>> 0;
	return () => {
		value = (value * 1_664_525 + 1_013_904_223) >>> 0;
		return value / 4_294_967_296;
	};
}

function modifierCombination(mask: number): SpeedModifiers {
	return {
		quickStart: (mask & 1) !== 0,
		turnLimit: (mask & 2) !== 0,
		hostileTakeover: (mask & 4) !== 0,
	};
}

function setup(
	count: PlayerCount,
	humanSeat: number | null = null,
	modifiers: SpeedModifiers = DEFAULT_MODIFIERS,
	profileOffset = 0,
): GameSetup {
	let aiOrdinal = 0;
	return {
		players: Array.from({ length: count }, (_, id) => {
			const human = id === humanSeat;
			const profile: AiProfile =
				humanSeat === null
					? id % 2 === 0
						? "aggressive"
						: "conservative"
					: ((human ? 0 : aiOrdinal++) + profileOffset) % 2 === 0
						? "aggressive"
						: "conservative";
			return {
				...defaultPlayerSetup(id),
				controller: human ? { type: "human" as const } : { type: "ai" as const, profile },
			};
		}),
		modifiers: { ...modifiers },
	};
}

function creditTotal(assets: readonly TradeAsset[]): number {
	return assets.reduce((total, asset) => total + (asset.kind === "credits" ? asset.amount : 0), 0);
}

/** A legal, deterministic Human driver; AI decisions remain canonical. */
function humanAction(state: GameState): AiAction {
	const player = decisionPlayer(state);
	switch (state.phase) {
		case "roll":
			return { type: "roll" };
		case "end-turn":
			return { type: "end-turn" };
		case "purchase":
			// Passing through the canonical purchase action naturally starts an auction.
			return { type: "pass" };
		case "upgrade":
		case "manage":
			return { type: "skip" };
		case "card":
			return { type: "card" };
		case "takeover":
			return { type: "takeover-decline" };
		case "liquidation": {
			const resolution = state.resolution;
			if (player.credits >= resolution.amount) return { type: "pay-debt" };
			if (
				resolution.reason === "fee" &&
				resolution.space === 14 &&
				player.escapeThrusters.length > 0
			) {
				return { type: "thruster" };
			}
			const assets = PURCHASABLE_INDICES.filter((index) => {
				const holding = state.holdings[index];
				return holding.status === "owned" && holding.ownerId === player.id;
			});
			const structure = assets.find((index) => {
				const holding = state.holdings[index];
				return holding.status === "owned" && holding.kind === "property" && holding.tier > 0;
			});
			if (structure !== undefined) return { type: "sell", space: structure };
			const mortgage = assets.find((index) => {
				const holding = state.holdings[index];
				return (
					holding.status === "owned" &&
					!holding.mortgaged &&
					(holding.kind === "galaxy" || holding.tier === 0)
				);
			});
			return mortgage === undefined ? { type: "bankrupt" } : { type: "mortgage", space: mortgage };
		}
		case "auction": {
			const resolution = state.resolution;
			const amount = resolution.currentBid + resolution.increment;
			return player.credits >= amount && resolution.currentBid < HUMAN_AUCTION_CEILING
				? { type: "auction-bid", amount }
				: { type: "auction-drop" };
		}
		case "trade": {
			const giveSector = state.resolution.give.find((asset) => asset.kind === "sector");
			const receivesSector = state.resolution.receive.some((asset) => asset.kind === "sector");
			if (giveSector?.kind === "sector" && !receivesSector) {
				// Quick Start sector offers are accepted at sector value and declined
				// when the requested credit payment is deliberately excessive.
				return creditTotal(state.resolution.receive) === getSpace(giveSector.space).price
					? { type: "trade-accept" }
					: { type: "trade-decline" };
			}
			// Equal-value credit offers are accepted; lopsided offers are declined.
			return creditTotal(state.resolution.give) === creditTotal(state.resolution.receive)
				? { type: "trade-accept" }
				: { type: "trade-decline" };
		}
		case "victory":
			return { type: "end-turn" };
	}
}

interface MatchConfig {
	seed: number;
	playerCount: PlayerCount;
	humanSeat: number | null;
	profileOffset: number;
	modifiers: SpeedModifiers;
	scriptedTrades: boolean;
}

interface TraceEntry {
	before: GameState;
	action: AiAction;
	/** Includes state, economy events, movement events, flight, and dice. */
	result: ActionExecutionResult;
}

interface Simulation {
	initialState: GameState;
	state: GameState;
	trace: TraceEntry[];
	eventCounts: Record<string, number>;
	steps: number;
	tradeOffers: number;
	acceptedTrades: number;
	declinedTrades: number;
	sectorAcceptedTrades: number;
	sectorDeclinedTrades: number;
	auctionStarts: number;
	auctionWins: number;
	humanTradeAccepts: number;
	humanTradeDeclines: number;
	humanAssetLiquidations: number;
}

// Credit offers are legal at the initial 1,500 CR balances. Quick Start matches
// use sector offers instead: the accepted sector is exchanged at its board price,
// while the declined offer requests the recipient's entire balance. Both controller types
// therefore produce one completion and one decline per match.
const CREDIT_TRADE_ACTIONS: readonly AiAction[] = [
	{
		type: "trade-offer",
		recipientId: 1,
		give: [{ kind: "credits", amount: 100 }],
		receive: [{ kind: "credits", amount: 100 }],
	},
	{
		type: "trade-offer",
		recipientId: 1,
		give: [{ kind: "credits", amount: 100 }],
		receive: [{ kind: "credits", amount: 1_000 }],
	},
];

function ownedTradeSector(state: GameState, playerId: number) {
	return (
		PURCHASABLE_INDICES.find((index) => {
			const holding = state.holdings[index];
			return (
				holding.status === "owned" &&
				holding.ownerId === playerId &&
				(holding.kind === "galaxy" || holding.tier === 0)
			);
		}) ?? null
	);
}

function scriptedTradeAction(state: GameState, index: number): AiAction {
	const fallback = CREDIT_TRADE_ACTIONS[index];
	if (!fallback) throw new Error(`Missing scripted trade ${index}`);
	if (!state.modifiers.quickStart) return fallback;
	const sector = ownedTradeSector(state, 0);
	if (!sector) return fallback;
	if (index === 0) {
		return {
			type: "trade-offer",
			recipientId: 1,
			give: [{ kind: "sector", space: sector }],
			receive: [{ kind: "credits", amount: getSpace(sector).price }],
		};
	}
	const recipientCredits = state.players[1]?.credits ?? 0;
	if (recipientCredits <= 0) return fallback;
	return {
		type: "trade-offer",
		recipientId: 1,
		give: [{ kind: "sector", space: sector }],
		receive: [{ kind: "credits", amount: recipientCredits }],
	};
}

function assertValidState(state: GameState, context: string): void {
	validateGameState(state);
	for (const player of state.players) {
		if (
			!Number.isFinite(player.credits) ||
			!Number.isSafeInteger(player.credits) ||
			player.credits < 0
		) {
			throw new Error(`${context}: player ${player.id} has invalid credits ${player.credits}`);
		}
	}
}

function naturalVictory(
	state: GameState,
	context: string,
): Extract<GameState, { phase: "victory" }> {
	if (state.phase !== "victory") {
		throw new Error(`${context}: simulation ended without natural victory`);
	}
	return state;
}

function runMatch(config: MatchConfig): Simulation {
	const rng = seededRandom(config.seed);
	let state = createGame(
		config.playerCount,
		setup(config.playerCount, config.humanSeat, config.modifiers, config.profileOffset),
		rng,
	);
	const initialState = state;
	const trace: TraceEntry[] = [];
	const eventCounts: Record<string, number> = {};
	const context = `seed ${config.seed}, ${config.playerCount} seats`;
	let scriptedOfferIndex = 0;
	let steps = 0;
	let humanTradeAccepts = 0;
	let humanTradeDeclines = 0;
	let humanAssetLiquidations = 0;
	let sectorAcceptedTrades = 0;
	let sectorDeclinedTrades = 0;
	assertValidState(state, `${context} initial state`);

	while (state.phase !== "victory") {
		if (steps >= HANG_WATCHDOG_ACTIONS) {
			throw new Error(
				`${context}: hang watchdog reached at round ${state.round}, phase ${state.phase}`,
			);
		}
		assertValidState(state, `${context} before action ${steps}`);
		const before = state;
		const decision = decisionPlayer(state);
		let action: AiAction | null;
		let scripted = false;
		if (
			config.scriptedTrades &&
			scriptedOfferIndex < CREDIT_TRADE_ACTIONS.length &&
			state.phase === "roll" &&
			state.round === 1 &&
			state.currentPlayerIndex === 0
		) {
			action = scriptedTradeAction(state, scriptedOfferIndex);
			scripted = true;
		} else {
			action = decision.controller.type === "ai" ? chooseAiAction(state) : humanAction(state);
		}
		if (!action) throw new Error(`${context}: no action in ${state.phase}`);

		// Use the canonical channel for the actual decision seat, including when
		// a scripted offer is made by an AI proposer.
		const result =
			decision.controller.type === "ai"
				? applyAiAction(state, action, { rng })
				: executeAction(state, action, { rng });
		if (scripted) scriptedOfferIndex += 1;
		trace.push({ before, action, result });

		for (const event of [...result.events, ...(result.flight?.economyEvents ?? [])]) {
			eventCounts[event.type] = (eventCounts[event.type] ?? 0) + 1;
		}
		if (
			before.phase === "trade" &&
			before.resolution.give.some((asset) => asset.kind === "sector")
		) {
			if (action.type === "trade-accept") sectorAcceptedTrades += 1;
			if (action.type === "trade-decline") sectorDeclinedTrades += 1;
		}
		if (decision.controller.type === "human") {
			if (action.type === "trade-accept") humanTradeAccepts += 1;
			if (action.type === "trade-decline") humanTradeDeclines += 1;
			if (
				before.phase === "liquidation" &&
				(action.type === "sell" || action.type === "mortgage" || action.type === "refinance")
			) {
				humanAssetLiquidations += 1;
			}
		}
		if (result.state === state) throw new Error(`${context}: deadlocked in ${state.phase}`);
		if (result.state.round < before.round) {
			throw new Error(`${context}: round moved backwards`);
		}
		state = result.state;
		steps += 1;
		assertValidState(state, `${context} after action ${steps}`);
	}

	assertValidState(state, `${context} terminal state`);
	naturalVictory(state, context);
	if (steps === 0) throw new Error(`${context}: terminal state had no progress`);
	return {
		initialState,
		state,
		trace,
		eventCounts,
		steps,
		tradeOffers: eventCounts["trade-offered"] ?? 0,
		acceptedTrades: eventCounts["trade-completed"] ?? 0,
		declinedTrades: eventCounts["trade-declined"] ?? 0,
		sectorAcceptedTrades,
		sectorDeclinedTrades,
		auctionStarts: eventCounts["auction-started"] ?? 0,
		auctionWins: eventCounts["auction-won"] ?? 0,
		humanTradeAccepts,
		humanTradeDeclines,
		humanAssetLiquidations,
	};
}

/** Re-run the entire seeded configuration and compare every state and event channel. */
function replayMatch(config: MatchConfig): Simulation {
	const first = runMatch(config);
	const second = runMatch(config);
	expect(second.initialState).toEqual(first.initialState);
	expect(second.trace).toEqual(first.trace);
	expect(second.state).toEqual(first.state);
	expect(second.steps).toBe(first.steps);
	expect(second.eventCounts).toEqual(first.eventCounts);
	return first;
}

const PLAYER_COUNTS: readonly PlayerCount[] = [2, 3, 4];
const MODIFIER_MATRIX: readonly SpeedModifiers[] = Array.from({ length: 8 }, (_, mask) =>
	modifierCombination(mask),
);

function makeMatrixConfigs(): MatchConfig[] {
	const configs: MatchConfig[] = [];
	for (const playerCount of PLAYER_COUNTS) {
		for (let modifierIndex = 0; modifierIndex < MODIFIER_MATRIX.length; modifierIndex += 1) {
			const modifiers = modifierCombination(modifierIndex);
			for (let variant = 0; variant < 5; variant += 1) {
				configs.push({
					seed: 100_000 + playerCount * 10_000 + modifierIndex * 10 + variant,
					playerCount,
					humanSeat: variant % playerCount,
					profileOffset: Math.floor(variant / playerCount) % 2,
					modifiers,
					scriptedTrades: true,
				});
			}
		}
	}
	return configs;
}

const MATRIX_CONFIGS = makeMatrixConfigs();

describe("deterministic AI balance simulations", () => {
	it("finishes seeded All-AI standard matches by elimination without a round cap", () => {
		const rounds: number[] = [];
		for (const playerCount of [2, 4] as const) {
			for (let seed = 1; seed <= 30; seed += 1) {
				const { state } = replayMatch({
					seed: seed + playerCount * 1_000,
					playerCount,
					humanSeat: null,
					profileOffset: 0,
					modifiers: { ...DEFAULT_MODIFIERS },
					scriptedTrades: false,
				});
				expect(state.phase).toBe("victory");
				expect(state.resolution?.kind).toBe("victory");
				if (state.resolution?.kind === "victory")
					expect(state.resolution.reason).toBe("elimination");
				expect(state.modifiers).toEqual({
					quickStart: false,
					turnLimit: false,
					hostileTakeover: false,
				});
				rounds.push(state.round);
			}
		}
		expect(rounds).toHaveLength(60);
		expect(rounds.every((round) => Number.isSafeInteger(round) && round >= 1)).toBe(true);
		const sortedRounds = [...rounds].sort((a, b) => a - b);
		const percentile = (fraction: number): number =>
			sortedRounds[Math.ceil(sortedRounds.length * fraction) - 1] ?? 0;
		expect(percentile(0.5)).toBeLessThanOrEqual(80);
		expect(percentile(0.95)).toBeLessThanOrEqual(160);
	});

	it("preserves the complete 120-seed modifier matrix shape", () => {
		expect(MATRIX_CONFIGS).toHaveLength(120);
		expect(new Set(MATRIX_CONFIGS.map((config) => config.seed)).size).toBe(120);
		for (const playerCount of PLAYER_COUNTS) {
			expect(MATRIX_CONFIGS.filter((config) => config.playerCount === playerCount)).toHaveLength(
				40,
			);
		}
		for (const field of ["quickStart", "turnLimit", "hostileTakeover"] as const) {
			expect(MATRIX_CONFIGS.filter((config) => config.modifiers[field])).toHaveLength(60);
			expect(MATRIX_CONFIGS.filter((config) => !config.modifiers[field])).toHaveLength(60);
		}
	});

	function verifyMatrix(configs: readonly MatchConfig[]): void {
		expect(configs).toHaveLength(30);
		expect(new Set(configs.map((config) => config.seed)).size).toBe(30);
		const playerCounts: Record<PlayerCount, number> = { 2: 0, 3: 0, 4: 0 };
		const auctionStartsByPlayerCount: Record<PlayerCount, number> = { 2: 0, 3: 0, 4: 0 };
		const auctionStartsByModifier = new Map<string, number>();
		const modifierShapes = new Set<string>();
		const aiProfiles = new Set<AiProfile>();
		const profilesByPlayerCount: Record<PlayerCount, Set<AiProfile>> = {
			2: new Set(),
			3: new Set(),
			4: new Set(),
		};
		const terminalRounds: number[] = [];
		let auctionStarts = 0;
		let auctionWins = 0;
		let acceptedTrades = 0;
		let declinedTrades = 0;
		let sectorAcceptedTrades = 0;
		let sectorDeclinedTrades = 0;
		let humanTradeAccepts = 0;
		let humanTradeDeclines = 0;
		let humanAssetLiquidations = 0;
		let eliminationVictories = 0;
		let turnLimitVictories = 0;

		for (const config of configs) {
			const result = replayMatch(config);
			const { state } = result;
			const resolution = naturalVictory(state, `seed ${config.seed}`).resolution;
			expect(result.steps).toBeGreaterThan(0);
			expect(state.round).toBeGreaterThanOrEqual(1);
			expect(state.modifiers).toEqual(config.modifiers);
			expect(result.tradeOffers).toBe(2);
			expect(result.acceptedTrades, `seed ${config.seed}`).toBe(1);
			expect(result.declinedTrades, `seed ${config.seed}`).toBe(1);
			if (!config.modifiers.turnLimit) expect(resolution.reason).toBe("elimination");
			if (resolution.reason === "turn-limit") {
				expect(state.round).toBeGreaterThanOrEqual(20);
			}
			const controllers = result.initialState.players.map((player) => player.controller);
			expect(controllers.some((controller) => controller.type === "human")).toBe(true);
			expect(controllers.some((controller) => controller.type === "ai")).toBe(true);
			const profiles = new Set<AiProfile>(
				controllers.flatMap((controller) => (controller.type === "ai" ? [controller.profile] : [])),
			);
			if (config.playerCount >= 3) expect(profiles.size).toBe(2);
			for (const profile of profiles) {
				aiProfiles.add(profile);
				profilesByPlayerCount[config.playerCount].add(profile);
			}

			playerCounts[config.playerCount] += 1;
			const modifierShape = JSON.stringify(config.modifiers);
			modifierShapes.add(modifierShape);
			terminalRounds.push(state.round);
			auctionStarts += result.auctionStarts;
			auctionStartsByPlayerCount[config.playerCount] += result.auctionStarts;
			auctionStartsByModifier.set(
				modifierShape,
				(auctionStartsByModifier.get(modifierShape) ?? 0) + result.auctionStarts,
			);
			auctionWins += result.auctionWins;
			acceptedTrades += result.acceptedTrades;
			declinedTrades += result.declinedTrades;
			sectorAcceptedTrades += result.sectorAcceptedTrades;
			sectorDeclinedTrades += result.sectorDeclinedTrades;
			humanTradeAccepts += result.humanTradeAccepts;
			humanTradeDeclines += result.humanTradeDeclines;
			humanAssetLiquidations += result.humanAssetLiquidations;
			if (resolution.reason === "elimination") eliminationVictories += 1;
			else turnLimitVictories += 1;
		}

		expect(modifierShapes.size).toBe(8);
		for (const playerCount of PLAYER_COUNTS) {
			expect(playerCounts[playerCount]).toBe(10);
			expect(auctionStartsByPlayerCount[playerCount]).toBeGreaterThan(0);
			expect(profilesByPlayerCount[playerCount]).toEqual(
				new Set<AiProfile>(["aggressive", "conservative"]),
			);
		}
		for (const modifiers of MODIFIER_MATRIX) {
			expect(auctionStartsByModifier.get(JSON.stringify(modifiers))).toBeGreaterThan(0);
		}
		for (const field of ["quickStart", "turnLimit", "hostileTakeover"] as const) {
			expect(configs.filter((config) => config.modifiers[field]).length).toBeGreaterThan(0);
			expect(configs.filter((config) => !config.modifiers[field]).length).toBeGreaterThan(0);
		}
		expect(aiProfiles).toEqual(new Set<AiProfile>(["aggressive", "conservative"]));
		expect(auctionStarts).toBeGreaterThan(0);
		expect(auctionWins).toBeGreaterThan(0);
		expect(acceptedTrades).toBe(configs.length);
		expect(declinedTrades).toBe(configs.length);
		const quickStartCount = configs.filter((config) => config.modifiers.quickStart).length;
		expect(sectorAcceptedTrades).toBe(quickStartCount);
		expect(sectorDeclinedTrades).toBe(quickStartCount);
		expect(humanTradeAccepts).toBe(configs.length / 3);
		expect(humanTradeDeclines).toBe(configs.length / 3);
		expect(humanAssetLiquidations).toBeGreaterThan(0);
		expect(eliminationVictories + turnLimitVictories).toBe(configs.length);
		expect(terminalRounds.every((round) => Number.isSafeInteger(round) && round >= 1)).toBe(true);
	}

	for (let batch = 0; batch < 4; batch += 1) {
		const configs = MATRIX_CONFIGS.filter((_, index) => index % 4 === batch);
		it(`replays mixed-controller batch ${batch + 1} across the complete modifier matrix`, () => {
			verifyMatrix(configs);
		});
	}
});
