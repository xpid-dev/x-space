/**
 * Deterministic headless balance simulation (Milestone 4).
 *
 * Replays the pure engine to completion for a seeded match and reports the
 * outcome — used by the balance test suite to verify that standard matches
 * (all optional Speed Modifiers OFF) finish cleanly by elimination without
 * crashes, infinite loops, or hidden round caps.
 *
 * Policy (documented; the engine remains the single source of truth for rules,
 * the sim only adds dialog-free player choices):
 *   - No dialogs: the landing outcome is settled via `decideLanding`.
 *   - Buy: unowned buyable space and the active player can afford it → buy.
 *   - Upgrade: own space with an affordable outpost/starbase → build (auto).
 *   - Rent: opponent-owned → pay if affordable, otherwise liquidate in order —
 *     sell all upgrades (highest refund first), mortgage owned spaces (highest
 *     mortgage value first), then pay rent, then declare bankruptcy if still short.
 *   - Hostile Takeover (when its modifier is on) is declined; rent settles normally.
 *     Standard matches run with all modifiers OFF, so this never fires.
 *   - Black Hole: the engine's trapped-turn rules apply (doubles escape,
 *     3rd-turn auto fuel pay).
 *   - Escape Thrusters are never used (no dialog equivalent in the sim).
 *   - Cards: drawn per the canonical engine path and applied atomically.
 *
 * The `maxRounds` guard is diagnostic only — it records a stall instead of
 * silently capping the match. A match that hits it is a finding, not a pass.
 *
 * Pure TypeScript: no Svelte, no DOM, no Math.random.
 */

import { type SeatConfig, settleAiTurn } from "./ai";
import { BOARD_INDEX_MAP } from "./board";
import {
	buyProperty,
	declareBankruptcy,
	isBuyable,
	mortgageProperty,
	mortgageValue,
	outpostRefund,
	payRent,
	sellAllUpgrades,
	starbaseRefund,
	upgradeProperty,
} from "./economy";
import { createGame, endTurn, rollDiceAndMove } from "./game";
import { decideLanding, type LandingOutcome, settleRent } from "./landing";
import { rentTable } from "./rent-table";
import { createSeededRng, SUB_TAG_CARDS, subStreamSeed } from "./rng";
import type { GameState, Modifiers, PlayerCount } from "./types";

export interface SimulateOptions {
	/** Non-negative integer seed (same seed → byte-identical match). */
	seed: number;
	playerCount: PlayerCount;
	/** Optional match modifiers (defaults OFF = standard match). */
	modifiers?: Partial<Modifiers>;
	/**
	 * Optional per-seat controllers. AI seats are played by the deterministic
	 * AI layer (settleAiTurn); absent/unknown seats play by the sim policy.
	 */
	seats?: SeatConfig[];
	/** Diagnostic stall guard — rounds beyond this end the match with stall=true. */
	maxRounds?: number;
}

export interface SimulationResult {
	seed: number;
	playerCount: PlayerCount;
	/** Winner index once the match is decided, else null (stalled on the guard). */
	winnerIndex: number | null;
	/** Final 1-based round counter. */
	rounds: number;
	/** Total rolls performed. */
	rolls: number;
	/** True when the diagnostic guard fired instead of the match ending. */
	stall: boolean;
	/** Final players (for survivor assertions). */
	finalPlayers: { id: number; bankrupt: boolean }[];
	/** Bounded diagnostic trace (last 40 entries) — never used by gameplay. */
	trace: string[];
}

const DEFAULT_MAX_ROUNDS = 400;

export function simulateMatch(options: SimulateOptions): SimulationResult {
	const maxRounds = options.maxRounds ?? DEFAULT_MAX_ROUNDS;
	const modifiers: Modifiers = {
		quickStart: options.modifiers?.quickStart ?? false,
		turnLimit: options.modifiers?.turnLimit ?? false,
		hostileTakeover: options.modifiers?.hostileTakeover ?? false,
	};
	const seats = options.seats?.slice(0, options.playerCount);
	let state = createGame(options.playerCount, { modifiers });
	const dice = createSeededRng(options.seed);
	const cards = createSeededRng(subStreamSeed(options.seed, SUB_TAG_CARDS));
	let rolls = 0;
	let stall = false;
	const trace: string[] = [];

	while (state.winnerIndex === null) {
		if (state.round > maxRounds) {
			stall = true;
			break;
		}
		const active = state.players[state.currentPlayerIndex];
		if (!active || active.bankrupt) {
			// Should be impossible in standard play (bankrupt players are skipped
			// by the engine); treat as a diagnostic stall rather than loop forever.
			stall = true;
			break;
		}

		const seat = seats?.[state.currentPlayerIndex];
		// AI seats play via the canonical engine AI layer (deterministic).
		if (seat?.kind === "ai") {
			const result = settleAiTurn(state, seat, (s) => rollDiceAndMove(s, dice.rng, cards.rng), 96);
			rolls += result.rolls;
			state = result.state;
			if (result.guardTripped) {
				stall = true;
				break;
			}
			continue;
		}

		state = rollDiceAndMove(state, dice.rng, cards.rng);
		rolls++;
		if (state.winnerIndex !== null) break;

		const move = state.lastMove;
		if (move && move.roll > 0 && !move.trapped) {
			const decision = decideLanding(state, false);
			const activeNow = state.players[state.currentPlayerIndex];
			trace.push(
				`r${state.round} P${state.currentPlayerIndex}(${Math.round(activeNow?.credits ?? -1)}cr)→${move.to} ${decision.outcome}`,
			);
			if (trace.length > 40) trace.shift();
			state = settleTurn(state, decision.outcome);
		} else {
			state = settleTurn(state);
		}
	}

	return {
		seed: options.seed,
		playerCount: options.playerCount,
		winnerIndex: state.winnerIndex,
		rounds: state.round,
		rolls,
		stall,
		finalPlayers: state.players.map((p) => ({ id: p.id, bankrupt: p.bankrupt })),
		trace,
	};
}

/**
 * Resolve the most recent move per the sim policy and consume the turn exactly once.
 *
 * After a liquidation bankruptcy the engine has already advanced past the bankrupt
 * player (see `declareBankruptcy`), so the turn must NOT be advanced again — an
 * unconditional `endTurn` would skip the next active player for the whole match.
 * Terminal when a winner is set. Pure: returns a new GameState.
 */
export function settleTurn(state: GameState, outcome?: LandingOutcome): GameState {
	if (state.winnerIndex !== null) return state;
	const move = state.lastMove;
	if (!move || move.roll === 0 || move.trapped) return endTurn(state);
	const rolledIdx = state.currentPlayerIndex;
	const effective = outcome ?? decideLanding(state, false).outcome;
	const next = settleLanding(state, effective);
	if (next.winnerIndex !== null) return next;
	if (next.currentPlayerIndex !== rolledIdx) return next;
	return endTurn(next);
}

/** Resolve the landing of the most recent move per the sim policy. */
function settleLanding(state: GameState, outcome: LandingOutcome): GameState {
	const move = state.lastMove;
	if (!move) return state;
	const activeIdx = state.currentPlayerIndex;

	switch (outcome) {
		case "buy":
			return buyProperty(state, move.to, activeIdx);
		case "upgrade":
			return upgradeProperty(state, move.to, "auto", activeIdx);
		case "paid": {
			const result = settleRent(state);
			if (result.paid) return result.state;
			// Defensive fallback (should not happen — decideLanding predicts affordability).
			return liquidate(state);
		}
		case "unaffordable":
			return liquidate(state);
		default:
			return state;
	}
}

/** Liquidation policy: sell upgrades (highest refund first) → mortgage highest-value
 *  owned space → pay rent → still short, declare bankruptcy. */
function liquidate(state: GameState): GameState {
	const activeIdx = state.currentPlayerIndex;
	const active = state.players[activeIdx];
	if (!active || state.winnerIndex !== null) return state;
	let next = state;

	// 1) Sell all upgrades on owned properties (highest refund first, bounded).
	for (let guard = 0; guard < 40; guard++) {
		const best = bestUpgradeRefund(next, activeIdx);
		if (!best) break;
		const after = sellAllUpgrades(next, best.index, activeIdx);
		if (after === next) break;
		next = after;
	}

	// 2) Mortgage owned spaces (highest mortgage value first, bounded).
	for (let guard = 0; guard < 40; guard++) {
		const best = bestMortgage(next, activeIdx);
		if (!best) break;
		const after = mortgageProperty(next, best.index, activeIdx);
		if (after === next) break;
		next = after;
	}

	// 3) Pay rent with liquidated funds if possible. A fully-paid rent is final —
	// the space's rent table does not change after payment, so "still owed" has to
	// come from the payment outcome, not from re-reading the rent table.
	let paid = false;
	const owed = rentAmountOwed(next);
	if (owed > 0) {
		const owner = next.ownership[next.lastMove?.to ?? -1]?.ownerId;
		const active2 = next.players[next.currentPlayerIndex];
		if (owner !== undefined && active2 && active2.credits >= owed) {
			const result = payRent(next, owner, owed);
			if (result.paid) {
				next = result.state;
				paid = true;
			}
		}
	}

	// 4) Rent not covered → declare bankruptcy (engine picks the creditor and advances the turn).
	if (!paid && owed > 0) {
		const finalActive = next.players[next.currentPlayerIndex];
		if (finalActive && !finalActive.bankrupt && next.winnerIndex === null) {
			const after = declareBankruptcy(next, next.currentPlayerIndex);
			if (after !== next) next = after;
		}
	}
	return next;
}

function rentAmountOwed(state: GameState): number {
	const move = state.lastMove;
	if (!move) return 0;
	return rentTable(state, move.to)?.currentRent ?? 0;
}

function bestUpgradeRefund(
	state: GameState,
	activeIdx: number,
): { index: number; refund: number } | null {
	let best: { index: number; refund: number } | null = null;
	for (const key of Object.keys(state.ownership)) {
		const index = Number(key);
		const ownership = state.ownership[index];
		if (ownership.ownerId !== activeIdx) continue;
		const space = BOARD_INDEX_MAP.get(index);
		if (space?.type !== "property") continue;
		const refund =
			(ownership.outposts ?? 0) * outpostRefund(space) +
			(ownership.starbase ? starbaseRefund(space) : 0);
		if (refund > 0 && (!best || refund > best.refund)) best = { index, refund };
	}
	return best;
}

function bestMortgage(
	state: GameState,
	activeIdx: number,
): { index: number; value: number } | null {
	let best: { index: number; value: number } | null = null;
	for (const key of Object.keys(state.ownership)) {
		const index = Number(key);
		const ownership = state.ownership[index];
		if (ownership.ownerId !== activeIdx) continue;
		const space = BOARD_INDEX_MAP.get(index);
		if (!space || !isBuyable(space)) continue;
		const value = mortgageValue(space);
		if (value > 0 && (!best || value > best.value)) best = { index, value };
	}
	return best;
}
