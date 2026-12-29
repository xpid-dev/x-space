import { BOARD_SIZE } from "$lib/engine/board";
import { getCardDefinition } from "$lib/engine/cards";
import { applyWarp } from "$lib/engine/moves";
import type { GameState, PlayerId } from "$lib/engine/types";

/**
 * One source of truth for "what did this roll commit actually do?"
 * Shared by SFX dispatch (src/lib/audio/sfx.ts) and the Enhanced
 * Visuals layer so warp/Earth detection can never drift apart again.
 *
 * The engine settles a whole roll atomically: dice travel, then a
 * single warp, then (if the landing was a card space) a card move —
 * all inside one commit. Warp/Earth facts must therefore be replayed
 * from the *pre-warp* dice landing, recomputing the card move from
 * the dice-settled position when a card is pending. Settled-position
 * diffs prove nothing: move-back / move-to / move-forward cards all
 * displace the ship, and move-back never warps.
 */

export interface WarpJump {
	from: 7 | 21;
	to: 21 | 7;
}

export interface Visit {
	position: number;
	/** Present when this visit is a warp jump (no stepping through the gap). */
	warpFrom?: 7 | 21;
}

export interface RollAnalysis {
	isRoll: boolean;
	playerId: PlayerId | null;
	/** Step visits for the dice leg, including a warp jump as the last visit. */
	diceVisits: Visit[];
	/** Step visits for a card move applied in the same commit, if any. */
	cardVisits: Visit[];
	/**
	 * SFX precedence: when a card is pending, its recomputed warp alone
	 * decides (move-back never warps); otherwise the dice warp decides.
	 */
	warped: boolean;
	warp?: WarpJump;
	/** True when any leg paid the Earth +200 grant (wrap or Beta warp). */
	earthPayout: boolean;
	/** Settled position of the rolling player (== next state's position). */
	finalPosition: number | null;
}

export const NO_ROLL: RollAnalysis = {
	isRoll: false,
	playerId: null,
	diceVisits: [],
	cardVisits: [],
	warped: false,
	earthPayout: false,
	finalPosition: null,
};

function warpJumpFor(position: number): WarpJump | null {
	if (position === 7) return { from: 7, to: 21 };
	if (position === 21) return { from: 21, to: 7 };
	return null;
}

/** Step visits from `start` forward `steps`, honouring a final warp jump. */
function forwardVisits(start: number, steps: number): { visits: Visit[]; warp: WarpJump | null } {
	const visits: Visit[] = [];
	for (let i = 1; i <= steps; i += 1) {
		visits.push({ position: (start + i) % BOARD_SIZE });
	}
	const landing = visits.at(-1)?.position;
	const warp = landing === undefined ? null : warpJumpFor(landing);
	if (warp) visits[visits.length - 1] = { position: warp.to, warpFrom: warp.from };
	return { visits, warp };
}

function backwardVisits(start: number, steps: number): Visit[] {
	const visits: Visit[] = [];
	for (let i = 1; i <= steps; i += 1) {
		visits.push({ position: (((start - i) % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE });
	}
	return visits;
}

export function analyzeRoll(prev: GameState | null, next: GameState): RollAnalysis {
	if (!prev || prev.winnerId !== null) return NO_ROLL;
	const prevPlayer = prev.players[prev.currentPlayerIndex];
	const nextPlayer = next.players[next.currentPlayerIndex];
	if (!prevPlayer || !nextPlayer || prevPlayer.id !== nextPlayer.id) return NO_ROLL;
	if (prev.hasRolled || !next.hasRolled || !next.lastRoll) return NO_ROLL;

	const rollTotal = next.lastRoll[0] + next.lastRoll[1];
	// A trapped ship that stays put (non-doubles, not yet eligible to pay)
	// never travels — even though hasRolled flips. Detect by settled
	// equality plus the engine's escape rules: doubles always escape and
	// move, and a third attempt with fuel also moves.
	const trappedStay =
		prevPlayer.inBlackHole &&
		nextPlayer.position === prevPlayer.position &&
		nextPlayer.inBlackHole &&
		nextPlayer.credits === prevPlayer.credits;
	if (trappedStay) {
		return {
			isRoll: true,
			playerId: prevPlayer.id,
			diceVisits: [],
			cardVisits: [],
			warped: false,
			earthPayout: false,
			finalPosition: nextPlayer.position,
		};
	}

	const rawTravel = prevPlayer.position + rollTotal;
	const diceSettled = applyWarp(rawTravel % BOARD_SIZE, prevPlayer.credits);
	const dice = forwardVisits(prevPlayer.position, rollTotal);
	const diceWarp = dice.warp ?? undefined;
	// Earth pays on forward wrap past 0, or when the dice warp is Beta
	// (21 -> 7 passes Earth). Alpha (7 -> 21) pays nothing.
	const diceEarth = rawTravel >= BOARD_SIZE || diceWarp?.from === 21;

	let cardVisits: Visit[] = [];
	let cardWarp: WarpJump | undefined;
	let cardEarth = false;
	let warped = diceWarp !== undefined;
	let warp = diceWarp;

	if (next.pendingAction?.type === "card") {
		try {
			const card = getCardDefinition(next.pendingAction.cardId);
			const effect = card.effect;
			if (effect.kind === "move-to") {
				const jump = warpJumpFor(effect.index);
				cardVisits = jump
					? [{ position: jump.to, warpFrom: jump.from }]
					: [{ position: effect.index }];
				cardWarp = jump ?? undefined;
				cardEarth = jump?.from === 21;
			} else if (effect.kind === "move-forward") {
				const segment = forwardVisits(diceSettled.position, effect.steps);
				cardVisits = segment.visits;
				cardWarp = segment.warp ?? undefined;
				cardEarth = diceSettled.position + effect.steps >= BOARD_SIZE || cardWarp?.from === 21;
			} else if (effect.kind === "move-back") {
				cardVisits = backwardVisits(diceSettled.position, effect.steps);
			} else if (effect.kind === "send-black-hole") {
				cardVisits = [{ position: 14 }];
			}
			// SFX precedence (preserved): a pending card decides warp alone.
			warped = cardWarp !== undefined;
			warp = cardWarp;
		} catch {
			// Unknown card ids must never break a transition; fall back to
			// the dice-only analysis and let the caller snap to settled.
			cardVisits = [];
		}
	}

	return {
		isRoll: true,
		playerId: prevPlayer.id,
		diceVisits: dice.visits,
		cardVisits,
		warped,
		warp,
		earthPayout: diceEarth || cardEarth,
		finalPosition: nextPlayer.position,
	};
}

/**
 * Movement plan for the view layer. `step` animates through the dice
 * (and card) visits; anything else — initial paint, non-roll commits,
 * trapped stays — snaps straight to the settled position. The plan
 * never blocks gameplay: the engine state is already settled.
 */
export type MovementPlan =
	| { kind: "step"; visits: Visit[]; to: number }
	| { kind: "direct"; to: number };

export function planMovement(prev: GameState | null, next: GameState): MovementPlan {
	const current = next.players[next.currentPlayerIndex];
	if (!current) return { kind: "direct", to: 0 };
	const analysis = analyzeRoll(prev, next);
	const visits = [...analysis.diceVisits, ...analysis.cardVisits];
	if (!analysis.isRoll || visits.length === 0) return { kind: "direct", to: current.position };
	// Trust the replay, but never animate away from the settled truth:
	// if the plan's last visit disagrees, snap instead of snapping later.
	if (visits.at(-1)?.position !== current.position) return { kind: "direct", to: current.position };
	return { kind: "step", visits, to: current.position };
}

/** CSS animation lengths for the one-shot roll effects in BoardGrid. */
export const WARP_EFFECT_MS = 900;
export const EARTH_EFFECT_MS = 1600;

/**
 * How long a roll effect stays mounted: the length of its CSS animation
 * (the longest when both fire), or 0 when there is nothing to show.
 * Effects are cleared by a timer of this length, never left infinite.
 */
export function effectDurationMs(warped: boolean, earth: boolean): number {
	return Math.max(warped ? WARP_EFFECT_MS : 0, earth ? EARTH_EFFECT_MS : 0);
}

/** Persistent trap state for the Black Hole vortex (not an event). */
export function trappedPlayerIds(game: GameState): PlayerId[] {
	return game.players.filter((p) => !p.bankrupt && p.inBlackHole).map((p) => p.id);
}

export function newlyTrappedPlayerId(prev: GameState | null, next: GameState): PlayerId | null {
	if (!prev) return null;
	for (const player of next.players) {
		const before = prev.players.find((p) => p.id === player.id);
		if (player.inBlackHole && before && !before.inBlackHole) return player.id;
	}
	return null;
}
