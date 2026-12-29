import { mulberry32 } from "../rng";
import { chooseAiAction, pendingActorId } from "./ai";
import { applyAiAction } from "./ai-dispatch";
import { getSpace } from "./board";
import {
	acceptTrade,
	auctionBid,
	auctionDropOut,
	buildUpgrade,
	buyProperty,
	buyTakeover,
	createGame,
	declareBankruptcy,
	dismissCard,
	endTurn,
	mortgageProperty,
	passProperty,
	passTakeover,
	payBlackHoleEscape,
	proposeTrade,
	rollDiceAndMove,
	sellUpgrade,
	skipUpgrade,
	useEscapeThrusters,
} from "./game";
import { DEFAULT_PLAYERS } from "./players";
import type { AiProfile, GameState, PlayerId, SpeedModifiers } from "./types";

/**
 * Deterministic headless balance simulation. Test-only helper: the step
 * ceiling is a fail-fast guard for tests, not a game rule — standard
 * matches have no round cap. Separate seeded dice/deck streams keep a
 * match reproducible from its seed.
 */
export const SIMULATION_STEP_CEILING = 20_000;

export interface SimulationResult {
	seed: number;
	playerCount: 2 | 3 | 4;
	winnerId: PlayerId;
	turns: number;
	rolls: number;
	rounds: number;
	finalState: GameState;
}

/** Resolve one liquidation pending action toward settlement. */
function stepLiquidation(state: GameState): GameState {
	const pending = state.pendingAction;
	if (pending?.type !== "liquidation") throw new Error("No liquidation pending");
	// Sell built tiers first (mortgaging with upgrades is illegal).
	for (const [index, ownership] of Object.entries(state.ownership)) {
		if (!ownership || ownership.ownerId !== pending.playerId) continue;
		const space = getSpace(Number(index));
		if (space.kind === "property" && (ownership.starbase || ownership.outposts > 0)) {
			return sellUpgrade(state, Number(index));
		}
	}
	for (const [index, ownership] of Object.entries(state.ownership)) {
		if (!ownership || ownership.ownerId !== pending.playerId) continue;
		const space = getSpace(Number(index));
		if (
			(space.kind === "property" || space.kind === "galaxy") &&
			!ownership.mortgaged &&
			!ownership.starbase &&
			ownership.outposts === 0
		) {
			return mortgageProperty(state, Number(index));
		}
	}
	return declareBankruptcy(state);
}

/**
 * Greedy bot: buy/build when affordable, escape the Black Hole, liquidate in legal order.
 * Seats with a non-null profile are driven by the pure `chooseAiAction`;
 * `null` seats keep the greedy human proxy (including its insertion-order
 * liquidation, unlike the AI's lowest-price ordering). A separate seeded
 * AI stream keeps dice/deck sequences identical to `playMatch`.
 */
function playMatchInternal(
	seed: number,
	playerCount: 2 | 3 | 4,
	seats: readonly (AiProfile | null)[],
	modifiers?: Partial<SpeedModifiers>,
): SimulationResult {
	if (seats.length !== playerCount) {
		throw new Error(`Expected ${playerCount} seat profiles, got ${seats.length}`);
	}
	const diceRng = mulberry32(seed);
	const deckRng = mulberry32(seed ^ 0x9e3779b9);
	const aiRng = mulberry32(seed ^ 0x51ed270b);
	const players = DEFAULT_PLAYERS.slice(0, playerCount).map((def, i) => ({
		...def,
		controller: seats[i] ? ("ai" as const) : ("human" as const),
		...(seats[i] ? { aiProfile: seats[i] } : {}),
	}));
	let state = createGame(playerCount, { rng: deckRng, players, modifiers });
	let turns = 0;
	let rolls = 0;
	let rounds = 1;

	let tradeOfferedThisTurn = false;
	let tradeTurnKey = "";
	while (state.winnerId === null) {
		if (turns >= SIMULATION_STEP_CEILING) {
			throw new Error(
				`Simulation ${playerCount}p seed ${seed} exceeded ${SIMULATION_STEP_CEILING} turns without a winner`,
			);
		}
		// Auctions are actor-driven, not turn-driven: the current bidder may
		// be an AI seat while a human landed. Dispatch pending-first.
		if (state.pendingAction?.type === "auction") {
			const bidderId = pendingActorId(state);
			const bidderSeat = bidderId !== null ? seats[bidderId] : null;
			if (bidderSeat) {
				const action = chooseAiAction(state, aiRng);
				const next = applyAiAction(state, action, diceRng, deckRng);
				if (!next) throw new Error(`AI returned illegal auction action: ${action.type}`);
				state = next;
				continue;
			}
			const pending = state.pendingAction;
			const nextMin =
				pending.currentBid === 0 ? pending.openingBid : pending.currentBid + pending.increment;
			const bidder = state.players[pending.currentBidderId];
			const auctionSpace = getSpace(pending.index);
			state =
				bidder &&
				bidder.credits >= nextMin &&
				(auctionSpace.kind === "property" || auctionSpace.kind === "galaxy") &&
				nextMin <= auctionSpace.price
					? auctionBid(state, nextMin)
					: auctionDropOut(state);
			continue;
		}
		const turnKey = `${state.currentPlayerIndex}:${state.round}:${state.hasRolled}`;
		if (turnKey !== tradeTurnKey) {
			tradeTurnKey = turnKey;
			tradeOfferedThisTurn = false;
		}
		const currentSeat = seats[state.currentPlayerIndex];
		if (currentSeat) {
			const before = state.currentPlayerIndex;
			const action = chooseAiAction(state, aiRng);
			if (action.type === "roll") rolls += 1;
			const next = applyAiAction(state, action, diceRng, deckRng);
			if (!next) throw new Error(`AI returned illegal action: ${action.type}`);
			state = next;
			if (action.type === "end-turn") {
				turns += 1;
				if (state.currentPlayerIndex < before) rounds += 1;
			}
			continue;
		}

		const pending = state.pendingAction;
		if (pending) {
			switch (pending.type) {
				case "buy": {
					const space = getSpace(pending.index);
					const player = state.players[pending.playerId];
					if (
						(space.kind === "property" || space.kind === "galaxy") &&
						player &&
						player.credits >= space.price
					) {
						state = buyProperty(state);
					} else {
						state = passProperty(state);
					}
					break;
				}
				case "upgrade": {
					const player = state.players[pending.playerId];
					const space = getSpace(pending.index);
					if (
						space.kind === "property" &&
						player &&
						player.credits >= Math.floor(space.price / 2)
					) {
						state = buildUpgrade(state);
					} else {
						state = skipUpgrade(state);
					}
					break;
				}
				case "card":
					state = dismissCard(state);
					break;
				case "takeover": {
					const player = state.players[pending.playerId];
					state =
						player && player.credits >= pending.amount ? buyTakeover(state) : passTakeover(state);
					break;
				}
				case "liquidation":
					state = stepLiquidation(state);
					break;
			}
			continue;
		}

		const current = state.players[state.currentPlayerIndex];
		if (!current) throw new Error("No current player in simulation");
		// Greedy trade proxy (once per turn, pre-roll): offer one un-upgraded
		// property for its list price in credits to the next solvent player.
		// AI recipients resolve synchronously; human recipients accept iff fair.
		if (!state.hasRolled && !tradeOfferedThisTurn) {
			tradeOfferedThisTurn = true;
			const tradable = Object.entries(state.ownership)
				.filter(
					([, o]) => o?.ownerId === current.id && !o.mortgaged && o.outposts === 0 && !o.starbase,
				)
				.map(([index]) => Number(index))
				.filter(
					(index) => getSpace(index).kind === "property" || getSpace(index).kind === "galaxy",
				);
			const recipient = state.players.find(
				(p) => p.id !== current.id && !p.bankrupt && p.credits >= 300,
			);
			const firstIndex = tradable[0];
			if (recipient && firstIndex !== undefined) {
				const space = getSpace(firstIndex);
				if (
					(space.kind === "property" || space.kind === "galaxy") &&
					recipient.credits >= space.price
				) {
					state = proposeTrade(state, {
						proposerId: current.id,
						recipientId: recipient.id,
						proposerCredits: 0,
						recipientCredits: space.price,
						proposerIndices: [firstIndex],
						recipientIndices: [],
						proposerThrusters: 0,
						recipientThrusters: 0,
					});
					if (state.pendingTrade) {
						state = acceptTrade(state);
					}
				}
			}
		}
		if (current.inBlackHole && !state.hasRolled) {
			const held = state.heldCards[current.id] ?? [];
			if (
				held.some((id) => id.endsWith(":escape-thrusters") || id.endsWith(":emergency-thrusters"))
			) {
				state = useEscapeThrusters(state);
				continue;
			}
			if (current.credits >= 50) {
				state = payBlackHoleEscape(state);
				continue;
			}
		}

		if (!state.hasRolled) {
			state = rollDiceAndMove(state, diceRng, deckRng);
			rolls += 1;
		} else {
			const before = state.currentPlayerIndex;
			state = endTurn(state);
			turns += 1;
			if (state.currentPlayerIndex < before) rounds += 1;
		}
	}

	return { seed, playerCount, winnerId: state.winnerId, turns, rolls, rounds, finalState: state };
}

/** All-human greedy simulation (the original balance suite). */
export function playMatch(
	seed: number,
	playerCount: 2 | 3 | 4,
	modifiers?: Partial<SpeedModifiers>,
): SimulationResult {
	return playMatchInternal(
		seed,
		playerCount,
		Array<AiProfile | null>(playerCount).fill(null),
		modifiers,
	);
}

/** Mixed Human/AI or All-AI simulation; `null` seats use the greedy human proxy. */
export function playAiMatch(
	seed: number,
	playerCount: 2 | 3 | 4,
	seats: readonly (AiProfile | null)[],
	modifiers?: Partial<SpeedModifiers>,
): SimulationResult {
	return playMatchInternal(seed, playerCount, seats, modifiers);
}
