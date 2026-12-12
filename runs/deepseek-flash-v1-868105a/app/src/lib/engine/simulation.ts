import { BLACK_HOLE_FUEL_COST, getSpace } from "./board";
import { getNetWorth, getOwnedSpaceIndices, ownsFullGroup } from "./economy";
import {
	buildUpgrade,
	buyHostileTakeover,
	buyProperty,
	createGame,
	declareBankruptcy,
	declineHostileTakeover,
	declinePurchase,
	dismissCard,
	endTurn,
	finishUpgrade,
	getActivePlayer,
	mortgageProperty,
	type PlayerCount,
	payBlackHoleFuel,
	rollDiceAndMove,
	sellUpgrade,
} from "./game";
import type { GameState, SpeedModifiers } from "./types";

/** Deterministic 32-bit PRNG (Mulberry32) for reproducible simulations. */
export function mulberry32(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let value = state;
		value = Math.imul(value ^ (value >>> 15), value | 1);
		value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
		return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
	};
}

export interface SimulationOptions {
	readonly modifiers?: Partial<SpeedModifiers>;
	/** Hard ceiling on engine actions; hitting it marks the run as stalled. */
	readonly maxActions?: number;
	/** Credits the bot keeps in reserve before buying or building. */
	readonly reserve?: number;
}

export interface SimulationResult {
	readonly seed: number;
	readonly playerCount: PlayerCount;
	readonly status: GameState["status"];
	readonly winnerId: number | null;
	readonly winnerName: string | null;
	readonly rounds: number;
	readonly turns: number;
	readonly bankruptcies: number;
	readonly actions: number;
	readonly credits: readonly number[];
	readonly netWorths: readonly number[];
	readonly logLength: number;
	readonly completed: boolean;
	readonly finalState: GameState;
}

function priceAtActive(state: GameState): number {
	const space = getSpace(getActivePlayer(state).position);
	return space.kind === "property" || space.kind === "galaxy" ? space.price : 0;
}

function takeoverPriceAtActive(state: GameState): number {
	return priceAtActive(state) * 2;
}

function upgradeCostAtActive(state: GameState): number {
	const space = getSpace(getActivePlayer(state).position);
	return space.kind === "property" ? space.upgradeCost : Number.POSITIVE_INFINITY;
}

/** Build one level while the engine still offers it; otherwise close the prompt. */
function buildOrFinish(state: GameState): GameState {
	const active = getActivePlayer(state);
	const space = getSpace(active.position);
	if (space.kind !== "property") return finishUpgrade(state);

	const ownership = state.ownership[space.index];
	if (!ownership) return finishUpgrade(state);
	if (ownership.upgrades >= 3 && !ownsFullGroup(state, active.id, space.group)) {
		return finishUpgrade(state);
	}
	if (active.credits < space.upgradeCost) return finishUpgrade(state);

	const next = buildUpgrade(state);
	return next === state ? finishUpgrade(state) : next;
}

/**
 * Canonical liquidation order: sell upgrades, mortgage unencumbered assets,
 * then declare bankruptcy. Bounded so a malformed state cannot spin forever.
 */
function resolveLiquidation(state: GameState): GameState {
	let current = state;
	for (let guard = 0; guard < 40; guard += 1) {
		const debt = current.pendingDebt;
		if (!debt || current.phase !== "awaiting-liquidation") return current;

		const owned = getOwnedSpaceIndices(current, debt.debtorId);
		const upgraded = owned.find((index) => (current.ownership[index]?.upgrades ?? 0) > 0);
		if (upgraded !== undefined) {
			const next = sellUpgrade(current, upgraded);
			if (next !== current) {
				current = next;
				continue;
			}
		}

		const mortgageable = owned.find((index) => !current.ownership[index]?.mortgaged);
		if (mortgageable !== undefined) {
			const next = mortgageProperty(current, mortgageable);
			if (next !== current) {
				current = next;
				continue;
			}
		}

		const next = declareBankruptcy(current);
		if (next === current) return current;
		current = next;
	}
	return current;
}

/**
 * Aggressive but legal auto-pilot used by the balance suite. It always claims
 * affordable sectors, builds whenever the engine allows, liquidates in the
 * engine's canonical order, and declares bankruptcy only when no asset remains.
 */
export function simulateGame(
	seed: number,
	playerCount: PlayerCount,
	options: SimulationOptions = {},
): SimulationResult {
	const random = mulberry32(seed);
	const maxActions = options.maxActions ?? 12_000;
	const reserve = options.reserve ?? (playerCount === 2 ? 60 : 40);
	let state = createGame(playerCount, { modifiers: options.modifiers }, random);
	let actions = 0;
	let completed = false;

	while (actions < maxActions) {
		actions += 1;
		if (state.status !== "playing") {
			completed = true;
			break;
		}

		const active = getActivePlayer(state);

		if (state.activeCardDraw) {
			state = dismissCard(state);
			continue;
		}

		switch (state.phase) {
			case "awaiting-roll": {
				const canPayFuel =
					active.inBlackHole && active.credits >= BLACK_HOLE_FUEL_COST + reserve + 150;
				if (canPayFuel) {
					const paid = payBlackHoleFuel(state);
					state = paid === state ? rollDiceAndMove(state, random, random) : paid;
				} else {
					state = rollDiceAndMove(state, random, random);
				}
				break;
			}
			case "awaiting-purchase": {
				state =
					active.credits >= priceAtActive(state) + reserve
						? buyProperty(state)
						: declinePurchase(state);
				break;
			}
			case "awaiting-takeover": {
				const affordable = active.credits >= takeoverPriceAtActive(state) + reserve;
				state = affordable ? buyHostileTakeover(state) : declineHostileTakeover(state);
				if (state.phase === "awaiting-takeover") {
					state = declineHostileTakeover(state);
				}
				break;
			}
			case "awaiting-upgrade": {
				const shouldBuild =
					active.credits >= upgradeCostAtActive(state) + reserve &&
					(state.ownership[active.position]?.upgrades ?? 0) < 4;
				state = shouldBuild ? buildOrFinish(state) : finishUpgrade(state);
				break;
			}
			case "awaiting-liquidation": {
				state = resolveLiquidation(state);
				break;
			}
			case "awaiting-end": {
				state = endTurn(state);
				break;
			}
		}
	}

	const bankruptcies = state.players.filter((player) => player.bankrupt).length;
	const winner = state.winnerId === null ? null : (state.players[state.winnerId] ?? null);

	return {
		seed,
		playerCount,
		status: state.status,
		winnerId: state.winnerId,
		winnerName: winner?.name ?? null,
		rounds: state.round,
		turns: state.turn,
		bankruptcies,
		actions,
		credits: state.players.map((player) => player.credits),
		netWorths: state.players.map((player) => getNetWorth(state, player.id)),
		logLength: state.log.length,
		completed,
		finalState: state,
	};
}
