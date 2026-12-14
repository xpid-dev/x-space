/**
 * Space Monopoly — deterministic balance simulation engine.
 *
 * Runs 60 seeded standard matches (30 two-player + 30 four-player, all optional
 * Speed Modifiers OFF) through the real engine with an injected seeded RNG.
 * The policy mirrors a reasonable player: buy what you can afford, build what
 * you can afford, take the cheapest escape from the Black Hole, liquidate to
 * cover rent or declare bankruptcy, and end the turn when nothing is pending.
 *
 * Asserts every match completes by elimination (last ship standing) with no
 * crashes, no infinite loops, and no hidden round caps. Match stats are
 * collected so tuning regressions are visible in the test output.
 */
import { SPACE_BY_INDEX, SPACES } from "./board";
import {
	canBuildOutpost,
	canBuildStarbase,
	outpostCost,
	playerNetWorth,
	starbaseCost,
} from "./economy";
import {
	buildUpgrade,
	buySpace,
	buyTakeover,
	createGame,
	declareBankruptcy,
	dismissCard,
	dismissPendingUpgrade,
	endTurn,
	mortgageSpace,
	passSpace,
	passTakeover,
	payFuelAndMove,
	playEscapeThrusters,
	rollDiceAndMove,
	sellUpgrade,
} from "./game";
import type { GameState, PlayerCount, Rng } from "./types";

/** Deterministic PRNG (mulberry32) — the same seed always produces the same match. */
export function mulberry32(seed: number): Rng {
	let a = seed >>> 0;
	return () => {
		a |= 0;
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

export interface SimResult {
	playerCount: PlayerCount;
	seed: number;
	turns: number;
	rounds: number;
	reason: "last-standing" | "turn-limit" | null;
	winnerId: number | null;
	winnerNetWorth: number;
	finished: boolean;
}

/** Per-match turn ceiling — a match must finish far below this to count as "clean". */
export const MAX_TURNS = 6000;

/** Resolve any pending forced dialogs for the active player (pure policy). */
export function settleDialogs(state: GameState, rng: Rng): GameState {
	let guard = 0;
	while (guard++ < 500) {
		if (state.victory) return state;
		const player = state.players[state.currentPlayerIndex];

		if (state.pendingCard) {
			state = dismissCard(state).state;
			continue;
		}
		if (state.pendingPurchase) {
			state = (player.credits >= state.pendingPurchase.price ? buySpace(state) : passSpace(state))
				.state;
			continue;
		}
		if (state.pendingTakeover) {
			state = (
				player.credits >= state.pendingTakeover.price ? buyTakeover(state) : passTakeover(state)
			).state;
			continue;
		}
		if (state.pendingUpgrade) {
			const space = SPACE_BY_INDEX[state.pendingUpgrade.spaceId];
			const rec = state.properties[state.pendingUpgrade.spaceId];
			if (space.kind !== "property" || !rec) {
				state = dismissPendingUpgrade(state).state;
				continue;
			}
			if (!rec.starbase && canBuildOutpost(rec) && player.credits >= outpostCost(space)) {
				state = buildUpgrade(state, "outpost").state;
				continue;
			}
			if (
				!rec.starbase &&
				canBuildStarbase(state, space, rec) &&
				player.credits >= starbaseCost(space)
			) {
				state = buildUpgrade(state, "starbase").state;
				continue;
			}
			state = dismissPendingUpgrade(state).state;
			continue;
		}
		if (state.pendingLiquidation) {
			const liq = state.pendingLiquidation;
			const credits = player.credits;
			if (credits >= liq.rentOwed) {
				// Already affordable — the engine's settleLiquidation clears it;
				// if it is still pending, nothing left to do.
				return state;
			}
			const owned = SPACES.filter(
				(s) => s.kind === "property" && state.properties[s.id]?.ownerId === player.id,
			);
			let acted = false;
			for (const space of owned) {
				if (state.properties[space.id].outposts > 0) {
					state = sellUpgrade(state, space.id, "outpost").state;
					acted = true;
					break;
				}
			}
			if (!acted) {
				for (const space of owned) {
					if (state.properties[space.id].starbase) {
						state = sellUpgrade(state, space.id, "starbase").state;
						acted = true;
						break;
					}
				}
			}
			if (!acted) {
				for (const space of owned) {
					const r = mortgageSpace(state, space.id);
					if (r.state !== state) {
						state = r.state;
						acted = true;
						break;
					}
				}
			}
			if (!acted) {
				state = declareBankruptcy(state).state;
				return state;
			}
			continue;
		}
		if (state.awaitingEscape) {
			const esc = state.awaitingEscape;
			if (esc.canPlayThrusters) {
				state = playEscapeThrusters(state, rng).state;
				continue;
			}
			if (esc.canAfford) {
				state = payFuelAndMove(state, rng).state;
				continue;
			}
			// Too broke to pay — stay trapped and hand the turn over.
			return endTurn(state);
		}
		return state;
	}
	return state;
}

/** Play one standard match (all optional Speed Modifiers OFF) to completion. */
export function playMatch(seed: number, playerCount: PlayerCount): SimResult {
	const rng = mulberry32(seed);
	let state = createGame(playerCount, { rng });
	let turns = 0;

	while (!state.victory && turns < MAX_TURNS) {
		turns++;

		// Settle any dialogs pending from a previous transition (e.g. the
		// turn just advanced after bankruptcy or a stay-trapped escape).
		state = settleDialogs(state, rng);
		if (state.victory) break;

		const rolled = rollDiceAndMove(state, rng);
		if (rolled.state === state) {
			// The engine refuses to roll (blocked state) — settle harder.
			state = settleDialogs(state, rng);
			if (state.victory) break;
			if (
				state.pendingPurchase ||
				state.pendingUpgrade ||
				state.pendingLiquidation ||
				state.pendingCard ||
				state.pendingTakeover
			) {
				// Truly stuck — force-end the turn to avoid an infinite loop.
				state = endTurn(state);
				continue;
			}
			// Everything resolved and nothing pending — end the turn.
			state = endTurn(state);
			continue;
		}
		state = rolled.state;
		state = settleDialogs(state, rng);
		if (state.victory) break;

		// End the active player's turn (nothing pending at this point).
		state = endTurn(state);
	}

	return {
		playerCount,
		seed,
		turns,
		rounds: state.roundNumber,
		reason: state.victory?.reason ?? null,
		winnerId: state.victory?.winnerId ?? null,
		winnerNetWorth: state.victory ? playerNetWorth(state, state.victory.winnerId) : 0,
		finished: state.victory !== null,
	};
}

/** Ranked summary of a batch of simulated matches. */
export function summarize(results: SimResult[]): {
	count: number;
	medianTurns: number;
	maxTurns: number;
	medianRounds: number;
	medianWinnerNetWorth: number;
	reasons: Record<string, number>;
} {
	const sortedTurns = results.map((r) => r.turns).sort((a, b) => a - b);
	const sortedRounds = results.map((r) => r.rounds).sort((a, b) => a - b);
	const sortedWorth = results.map((r) => r.winnerNetWorth).sort((a, b) => a - b);
	const median = (xs: number[]): number => {
		const mid = Math.floor(xs.length / 2);
		return xs.length % 2 === 0 ? (xs[mid - 1] + xs[mid]) / 2 : xs[mid];
	};
	const reasons: Record<string, number> = {};
	for (const r of results) {
		const key = r.reason ?? "none";
		reasons[key] = (reasons[key] ?? 0) + 1;
	}
	return {
		count: results.length,
		medianTurns: median(sortedTurns),
		maxTurns: sortedTurns[sortedTurns.length - 1] ?? 0,
		medianRounds: median(sortedRounds),
		medianWinnerNetWorth: median(sortedWorth),
		reasons,
	};
}
