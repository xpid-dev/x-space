import { describe, expect, it } from "vitest";
import { type AiAction, chooseAiAction } from "./ai";
import {
	acceptTrade,
	bidAuction,
	buildUpgrade,
	buyProperty,
	buyTakeover,
	cancelUpgrade,
	createGame,
	declareBankruptcy,
	declineTrade,
	dropAuction,
	endTurn,
	mortgageProperty,
	passPurchase,
	passTakeover,
	payDebt,
	payFuelAndEscape,
	proposeTrade,
	resolveCard,
	rollDiceAndMove,
	sellUpgrade,
	skipUpgrade,
	useEscapeThrusters,
} from "./game";
import { PLAYER_COLORS, PLAYER_ICONS } from "./rules";
import { actingPlayer } from "./state";
import { validateTradeOffer } from "./trading";
import type {
	GameState,
	PlayerCount,
	PlayerSetup,
	RandomSource,
	SpeedModifiers,
	TradeOffer,
	TradeSide,
} from "./types";
import { assertGameState } from "./validation";

const DIAGNOSTIC_TURN_LIMIT = 1000;
const TARGET_PLAYER_TURNS = 240;

interface SimulationOptions {
	readonly players?: readonly PlayerSetup[];
	readonly trades?: boolean;
	readonly modifiers?: Partial<SpeedModifiers>;
	readonly seedThrusters?: boolean;
}

interface SimulationResult {
	readonly turns: number;
	readonly round: number;
	readonly trades: number;
	readonly accepted: number;
	readonly declined: number;
	readonly auctions: number;
	readonly assetOffers: number;
	readonly thrusterOffers: number;
	readonly takeovers: number;
	readonly state: GameState;
	readonly trace: readonly string[];
}

function seededRandom(seed: number): RandomSource {
	let value = seed >>> 0;
	return () => {
		value = (value + 0x6d2b79f5) >>> 0;
		let next = value;
		next = Math.imul(next ^ (next >>> 15), next | 1);
		next ^= next + Math.imul(next ^ (next >>> 7), next | 61);
		return ((next ^ (next >>> 14)) >>> 0) / 4294967296;
	};
}

function mixedCrew(playerCount: PlayerCount, seed: number): readonly PlayerSetup[] {
	return Array.from({ length: playerCount }, (_, index): PlayerSetup => {
		const ai = index % 2 === 1;
		return {
			name: `P${index + 1}`,
			color: PLAYER_COLORS[index] ?? "cyan",
			icon: PLAYER_ICONS[index] ?? "rocket",
			controller: ai ? "ai" : "human",
			...(ai
				? {
						aiProfile:
							(seed + index) % 2 === 0 ? ("aggressive" as const) : ("conservative" as const),
					}
				: {}),
		};
	});
}

function side(overrides: Partial<TradeSide> = {}): TradeSide {
	return { credits: 0, spaceIndexes: [], escapeThrusters: 0, ...overrides };
}

function offer(
	proposerId: number,
	recipientId: number,
	proposerSide: Partial<TradeSide>,
	recipientSide: Partial<TradeSide>,
): TradeOffer {
	return {
		proposerId,
		recipientId,
		proposerSide: side(proposerSide),
		recipientSide: side(recipientSide),
	};
}

function validOffer(state: GameState, candidate: TradeOffer): boolean {
	try {
		validateTradeOffer(state, candidate);
		return true;
	} catch {
		return false;
	}
}

function tradeFor(state: GameState, seed: number, turn: number): TradeOffer | null {
	if (turn % 5 !== 0) return null;
	const proposer = state.players[state.currentPlayerIndex];
	if (proposer?.controller !== "human") return null;
	const recipient = state.players.find(
		(player) => player.id !== proposer.id && !player.bankrupt && player.controller === "ai",
	);
	if (!recipient || proposer.credits < 1 || recipient.credits < 1) return null;
	const proposerGives = seed % 2 === 0;
	const candidates: TradeOffer[] = [];
	const proposerAssets = state.assets.filter(
		(asset) => asset.ownerId === proposer.id && asset.tier === 0,
	);
	const recipientAssets = state.assets.filter(
		(asset) => asset.ownerId === recipient.id && asset.tier === 0,
	);
	const assetFromProposer = proposerGives ? proposerAssets[0] : recipientAssets[0];
	if (assetFromProposer) {
		candidates.push(
			proposerGives
				? offer(
						proposer.id,
						recipient.id,
						{ spaceIndexes: [assetFromProposer.spaceIndex] },
						{ credits: 1 },
					)
				: offer(
						proposer.id,
						recipient.id,
						{ credits: 1 },
						{ spaceIndexes: [assetFromProposer.spaceIndex] },
					),
		);
	}
	const proposerHasThrusters = proposer.heldCards.includes("escape-thrusters");
	const recipientHasThrusters = recipient.heldCards.includes("escape-thrusters");
	if (proposerHasThrusters) {
		candidates.unshift(offer(proposer.id, recipient.id, { escapeThrusters: 1 }, { credits: 1 }));
	}
	if (recipientHasThrusters) {
		candidates.unshift(offer(proposer.id, recipient.id, { credits: 1 }, { escapeThrusters: 1 }));
	}
	candidates.push(
		offer(
			proposer.id,
			recipient.id,
			{ credits: proposerGives ? 1 : 0 },
			{ credits: proposerGives ? 0 : 1 },
		),
	);
	return candidates.find((candidate) => validOffer(state, candidate)) ?? null;
}

function applyAction(state: GameState, action: AiAction, random: RandomSource): GameState {
	switch (action.kind) {
		case "roll":
			return rollDiceAndMove(state, action.dice, random);
		case "end-turn":
		case "decline-fuel":
			return endTurn(state);
		case "buy":
			return buyProperty(state);
		case "pass":
			return passPurchase(state);
		case "build":
			return buildUpgrade(state);
		case "skip-upgrade":
			return skipUpgrade(state);
		case "pay-fuel":
			return payFuelAndEscape(state, random);
		case "use-thrusters":
			return useEscapeThrusters(state, random);
		case "resolve-card":
			return resolveCard(state, action.keep, random);
		case "buy-takeover":
			return buyTakeover(state);
		case "pass-takeover":
			return passTakeover(state);
		case "pay-debt":
			return payDebt(state);
		case "sell":
			return sellUpgrade(state, action.spaceIndex);
		case "mortgage":
			return mortgageProperty(state, action.spaceIndex);
		case "cancel-upgrade":
			return cancelUpgrade(state);
		case "bankrupt":
			return declareBankruptcy(state);
		case "auction-bid":
			return bidAuction(state, action.amount);
		case "auction-drop":
			return dropAuction(state);
		case "accept-trade":
			return acceptTrade(state);
		case "decline-trade":
			return declineTrade(state);
		default: {
			const _exhaustive: never = action;
			throw new RangeError(`Unknown AI action: ${String(_exhaustive)}`);
		}
	}
}

function traceState(state: GameState): string {
	const players = state.players
		.map((player) => `${player.id}:${player.credits}:${player.bankrupt ? 1 : 0}`)
		.join(",");
	const assets = state.assets.map((asset) => `${asset.spaceIndex}:${asset.ownerId}`).join(",");
	return `${state.phase.status}:${state.currentPlayerIndex}:${players}:${assets}`;
}

function simulateMatch(
	playerCount: PlayerCount,
	seed: number,
	options: SimulationOptions = {},
): SimulationResult {
	const random = seededRandom(seed);
	let state = createGame(playerCount, {
		random,
		...(options.players ? { players: options.players } : {}),
		...(options.modifiers ? { modifiers: options.modifiers } : {}),
	});
	if (options.seedThrusters) {
		const deck = state.decks["subspace-transmission"];
		state = {
			...state,
			players: state.players.map((player, index) =>
				index === 0 ? { ...player, heldCards: [...player.heldCards, "escape-thrusters"] } : player,
			),
			decks: {
				...state.decks,
				"subspace-transmission": {
					...deck,
					draw: deck.draw.filter((card) => card !== "escape-thrusters"),
					discard: deck.discard.filter((card) => card !== "escape-thrusters"),
				},
			},
		};
	}
	let turns = 0;
	let iterations = 0;
	let trades = 0;
	let accepted = 0;
	let declined = 0;
	let auctions = 0;
	let assetOffers = 0;
	let thrusterOffers = 0;
	let takeovers = 0;
	let lastTradeTurn = -1;
	const trace: string[] = [];
	while (state.phase.status !== "victory") {
		if (iterations >= DIAGNOSTIC_TURN_LIMIT) {
			throw new Error(
				`Seed ${seed} did not finish after ${iterations} iterations at round ${state.round}: ${state.players.map((player) => `${player.id}:${player.credits}`).join(", ")}; ${state.phase.status}`,
			);
		}
		iterations += 1;
		if (state.phase.status === "awaiting-roll" && options.trades && lastTradeTurn !== turns) {
			const proposed = tradeFor(state, seed, turns);
			if (proposed) {
				state = proposeTrade(state, proposed);
				trades += 1;
				lastTradeTurn = turns;
				if (
					proposed.proposerSide.spaceIndexes.length + proposed.recipientSide.spaceIndexes.length >
					0
				) {
					assetOffers += 1;
				}
				if (proposed.proposerSide.escapeThrusters + proposed.recipientSide.escapeThrusters > 0) {
					thrusterOffers += 1;
				}
				assertGameState(state);
				trace.push(traceState(state));
				continue;
			}
		}
		const actor = actingPlayer(state);
		const action = chooseAiAction(
			state,
			random,
			actor.controller === "human" ? "aggressive" : undefined,
			undefined,
			actor.id,
		);
		if (!action) throw new Error(`Seed ${seed} stalled in ${state.phase.status}`);
		if (state.phase.status === "auction") auctions += 1;
		if (state.phase.status === "takeover") takeovers += 1;
		if (state.phase.status === "trade") {
			const currentOffer = state.phase.offer;
			const hasAssets =
				currentOffer.proposerSide.spaceIndexes.length +
					currentOffer.recipientSide.spaceIndexes.length >
				0;
			const hasThrusters =
				currentOffer.proposerSide.escapeThrusters + currentOffer.recipientSide.escapeThrusters > 0;
			if (action.kind === "accept-trade") {
				accepted += 1;
				if (hasAssets) assetOffers += 1;
				if (hasThrusters) thrusterOffers += 1;
			} else if (action.kind === "decline-trade") {
				declined += 1;
			} else {
				throw new Error(`Seed ${seed} received an invalid trade action`);
			}
		}
		const previous = state;
		state = applyAction(state, action, random);
		if (state === previous) throw new Error(`Seed ${seed} did not advance`);
		if (action.kind === "roll") turns += 1;
		assertGameState(state);
		trace.push(traceState(state));
	}
	if (state.phase.status !== "victory") throw new Error(`Seed ${seed} did not reach victory`);
	if (state.phase.reason === "turn-limit" && !state.modifiers.turnLimit) {
		throw new Error(`Seed ${seed} used Turn Limit without its modifier`);
	}
	if (
		state.phase.reason !== "turn-limit" &&
		state.players.filter((player) => !player.bankrupt).length !== 1
	) {
		throw new Error(`Seed ${seed} has no unique survivor`);
	}
	return {
		turns,
		round: state.round,
		trades,
		accepted,
		declined,
		auctions,
		assetOffers,
		thrusterOffers,
		takeovers,
		state,
		trace,
	};
}

function expectReplay(
	playerCount: PlayerCount,
	seed: number,
	options: SimulationOptions,
): SimulationResult {
	const first = simulateMatch(playerCount, seed, options);
	const second = simulateMatch(playerCount, seed, options);
	expect(second.state).toEqual(first.state);
	expect(second.trace).toEqual(first.trace);
	return first;
}

describe("standard-match balance simulations", () => {
	for (const playerCount of [2, 4] as const) {
		for (let chunk = 0; chunk < 6; chunk += 1) {
			it(`finishes ${playerCount}-player seeds ${chunk * 10 + 1}–${chunk * 10 + 10} by elimination`, () => {
				for (let index = 0; index < 10; index += 1) {
					const seed = playerCount * 1000 + chunk * 10 + index;
					const result = expectReplay(playerCount, seed, {
						players: mixedCrew(playerCount, seed),
						trades: true,
					});
					expect(result.state.phase).toMatchObject({ status: "victory", reason: "elimination" });
					expect(result.turns, `seed ${seed}`).toBeLessThanOrEqual(TARGET_PLAYER_TURNS);
				}
			});
		}
	}
});

describe("Fast-Pace deterministic simulations", () => {
	it("handles legal takeovers and Turn Limit victories across mixed matches", () => {
		const counts: readonly PlayerCount[] = [2, 3, 4];
		let turnLimitVictories = 0;
		let takeovers = 0;
		for (let index = 0; index < 20; index += 1) {
			const seed = 7000 + index;
			const playerCount = counts[index % counts.length] ?? 2;
			const result = expectReplay(playerCount, seed, {
				players: mixedCrew(playerCount, seed),
				trades: true,
				modifiers: { quickStart: true, turnLimit: true, hostileTakeover: true },
			});
			expect(result.state.phase.status).toBe("victory");
			if (result.state.phase.status === "victory" && result.state.phase.reason === "turn-limit") {
				turnLimitVictories += 1;
			}
			takeovers += result.takeovers;
		}
		expect(turnLimitVictories).toBeGreaterThan(0);
		expect(takeovers).toBeGreaterThan(0);
	});
});

describe("auction and trading simulations", () => {
	it("exercises accepted and declined Human/AI trades across deterministic matches", () => {
		const players: readonly PlayerSetup[] = [
			{ name: "Human", color: "cyan", icon: "rocket", controller: "human" },
			{
				name: "AI",
				color: "amber",
				icon: "satellite",
				controller: "ai",
				aiProfile: "aggressive",
			},
		];
		let accepted = 0;
		let declined = 0;
		let auctions = 0;
		let assetOffers = 0;
		let thrusterOffers = 0;
		for (const seed of [2001, 2002, 2003, 2004]) {
			const result = simulateMatch(2, seed, { players, trades: true, seedThrusters: true });
			accepted += result.accepted;
			declined += result.declined;
			auctions += result.auctions;
			assetOffers += result.assetOffers;
			thrusterOffers += result.thrusterOffers;
			expect(result.trades).toBeGreaterThan(0);
		}
		expect(accepted).toBeGreaterThan(0);
		expect(declined).toBeGreaterThan(0);
		expect(auctions).toBeGreaterThan(0);
		expect(assetOffers).toBeGreaterThan(0);
		expect(thrusterOffers).toBeGreaterThan(0);
	});
});
