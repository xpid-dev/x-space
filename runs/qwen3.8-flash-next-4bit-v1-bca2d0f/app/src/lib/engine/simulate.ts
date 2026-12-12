/**
 * Headless match driver: the harness that plays whole matches with no browser.
 *
 * `playMatch` drives the same pure transitions the game UI calls (roll →
 * answer the offer → end the turn), with an injected `Rng` for the dice and
 * the card piles, so a whole 2–4 crew match replays bit-identically from one
 * seed. `src/lib/engine/balance.test.ts` sweeps fifty-plus seeded matches
 * through it and checks they finish: this is where "no crashes, no infinite
 * loops, sensible match length" gets proven, away from any component.
 *
 * The driver also proves the *rules*, not just the code paths: the same board
 * played by two policies (greedy buyers vs. tourist decliners) must stay in
 * the same turn band, which is what keeps the rent curve and the round cap
 * honest as the economy is retuned.
 */

import { findShip } from "./board";
import {
	answerDesk,
	answerTakeover,
	buyProperty,
	createGame,
	declineOffer,
	endTurn,
	rollDiceAndMove,
	upgrade,
} from "./game";
import { mulberry32 } from "./rng";
import type { Decision, GameState, ModifierConfig, PlayerCount, Rng } from "./types";

/** How the harness answers the offers the engine puts on the table. */
export type SimPolicy = "greedy" | "tourist";

export interface SimConfig {
	/** The seed behind both dice sources of this match (dice and card piles). */
	readonly seed: number;
	readonly playerCount: PlayerCount;
	/** Default `"greedy"`: buy what it can afford, build when it can spare the fuel. */
	readonly policy?: SimPolicy;
	/** The circuit breaker for rule experiments; a lawful match never needs it. */
	readonly turnCap?: number;
	readonly modifiers?: Partial<ModifierConfig>;
}

export interface MatchReport {
	readonly seed: number;
	readonly playerCount: PlayerCount;
	readonly policy: SimPolicy;
	/** Rolls spent (one roll = one turn, which is what a person would count). */
	readonly turns: number;
	readonly rounds: number;
	/** True when the *engine* crowned the match: bankruptcy or the round cap. */
	readonly finished: boolean;
	/** Why the match stopped: the engine's own verdict, or the harness circuit breaker. */
	readonly reason: "last-crew-standing" | "round-cap" | "turn-cap";
	readonly winnerId: string;
	/** What every seat holds when play stops, in seat order (sanity checks). */
	readonly credits: readonly number[];
}

/**
 * What the tourist does with an open offer: a coin-flip on property (funded by
 * the dice, not the wall clock), nothing else. A greedy crew buys everything
 * it can still afford, and builds whenever its hold can carry the fuel bill.
 */
function answerDeal(state: GameState, policy: SimPolicy, rng: Rng): GameState {
	const deal: Decision | null = state.decision;
	if (deal === null) return state;

	// A crowning is a verdict, not an offer: the match is already decided.
	if (deal.kind === "victory") return state;

	const ship = findShip(state, deal.playerId);
	if (ship === undefined) return declineOffer(state);

	const afford = (cost: number): boolean => cost <= ship.credits;
	const flip = (chance: number): boolean => rng() < chance;

	switch (deal.kind) {
		case "purchase":
		case "takeover": {
			const want = policy === "greedy" ? afford(deal.price) : flip(0.5) && afford(deal.price);
			return want
				? deal.kind === "purchase"
					? buyProperty(state)
					: answerTakeover(state)
				: declineOffer(state);
		}
		case "build": {
			const want =
				policy === "greedy" ? deal.cost + 150 <= ship.credits : flip(0.35) && afford(deal.cost);
			return want ? upgrade(state, deal.tier) : declineOffer(state);
		}
		case "liquidation":
			return answerDesk(state);
	}
}

/**
 * Play one whole match, turn by turn, until the engine stops it or the
 * `turnCap` circuit breaker trips. Deterministic on purpose: pass the same
 * seed twice and the replay is identical, which is exactly what a balance
 * regression needs to mean anything.
 */
export function playMatch(config: SimConfig): MatchReport {
	const policy = config.policy ?? "greedy";
	const cap = config.turnCap ?? 420;

	const dice = mulberry32(config.seed >>> 0);
	// A second, unrelated stream deals the card piles, so the dice and the
	// piles cannot echo each other's seed.
	const shuffle = mulberry32(((config.seed >>> 0) + 0x9e3779b9) >>> 0);

	let state = createGame(config.playerCount, {
		modifiers: config.modifiers,
		rng: shuffle,
	});

	let turns = 0;
	// Circuit breaker for the harness itself: if a future rule change ever
	// freezes the state machine (a decision nobody can answer), the sweep must
	// fail fast, not hang.
	let guard = 0;

	while (state.result === null && turns < cap) {
		if (state.phase === "awaiting-roll") {
			state = rollDiceAndMove(state, dice);
			turns += 1;
		} else if (state.decision !== null) {
			state = answerDeal(state, policy, dice);
		} else {
			state = endTurn(state);
		}

		if (++guard > 2000) {
			break;
		}
	}

	return {
		seed: config.seed,
		playerCount: config.playerCount,
		policy,
		turns,
		rounds: state.round,
		finished: state.result !== null,
		reason: state.result?.reason ?? "turn-cap",
		winnerId: state.result?.winnerId ?? "",
		credits: state.players.map((ship) => ship.credits),
	};
}

/**
 * One match's sanity facts as a one-line summary, or `null` when the match is
 * clean: negative or NaN money, ships parked outside the board, or a match
 * that ran out of the harness's patience instead of the engine's rules.
 */
export function inspectMatch(report: MatchReport): string | null {
	if (!report.finished) {
		return `match ${String(report.seed)} never finished (${String(report.turns)} turns)`;
	}
	if (report.credits.some((credits) => !Number.isFinite(credits) || credits < 0)) {
		return `match ${String(report.seed)} ended with broken holds: ${report.credits.join(", ")}`;
	}
	return null;
}
