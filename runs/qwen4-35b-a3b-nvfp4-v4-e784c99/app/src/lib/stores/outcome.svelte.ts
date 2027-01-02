/**
 * Settled-outcome pipeline shared by every store action (docs/ENGINEERING.md §1).
 * applyOutcome owns the "write settled state → stage log → FX cue → audio cue
 * → persist" contract; the phase-guarded action helpers (landing,
 * liquidation, turn advance, escape flight) all commit through it, so
 * persistence parity holds on every transition. Split from game.svelte.ts to
 * keep both modules cohesive under the ratchet's per-file budget.
 */
import { playSfx } from "$lib/audio/sfx";
import { resolveLanding } from "$lib/engine/economy";
import { resolveBlackHole } from "$lib/engine/game";
import type { GameState, TurnEvent, TurnOutcome } from "$lib/engine/types";
import { kickAiTurn } from "./ai.svelte";
import { signalHandoff } from "./card-cues.svelte";
import { playFuelFlight, resetDiceView } from "./choreography";
import { saveGame } from "./persistence";
import { state } from "./store-state.svelte";

/** Build lock-in FX cue lifetime (docs/DESIGN-BRIEF.md §5 beat 7: 450–600ms). */
const BUILD_FX_MS = 620;

let buildFxTimer: ReturnType<typeof setTimeout> | null = null;

export function releaseBuildFxTimer(): void {
	if (buildFxTimer !== null) {
		clearTimeout(buildFxTimer);
		buildFxTimer = null;
	}
}

export function persist(): void {
	if (state.game) saveGame(state.game);
}

/** Applies a settled economy outcome: state, staged log, FX cue, persistence. */
export function applyOutcome(
	outcome: TurnOutcome,
	lastEvents: readonly TurnEvent[] = outcome.events,
): void {
	state.game = outcome.state;
	state.stagedLog = outcome.state.log;
	state.lastEvents = lastEvents;
	cueForEvents(outcome.events);
	// M7: an auction opening hands the bid cursor to whoever is next —
	// an AI cursor bid needs the controller kicked (idempotent otherwise).
	if (outcome.events.some((e) => e.type === "auctionOpened")) kickAiTurn();
	const built = outcome.events.find(
		(e): e is Extract<TurnEvent, { type: "built" }> => e.type === "built",
	);
	if (built) {
		state.buildFx = { tile: built.tile, tier: built.tier };
		releaseBuildFxTimer();
		buildFxTimer = setTimeout(() => {
			state.buildFx = null;
			buildFxTimer = null;
		}, BUILD_FX_MS);
	}
	persist();
}

/** Maps settled turn events to the synthesized audio palette (M4/M7). */
function cueForEvents(events: readonly TurnEvent[]): void {
	if (events.some((e) => e.type === "victory")) {
		playSfx("victory");
		return;
	}
	if (events.some((e) => e.type === "built")) {
		playSfx("build");
		return;
	}
	if (events.some((e) => e.type === "auctionWon")) {
		playSfx("gavel");
		return;
	}
	if (events.some((e) => e.type === "tradeExecuted")) {
		playSfx("tradeConfirm");
		return;
	}
	if (events.some((e) => e.type === "bidPlaced")) {
		playSfx("bidTick");
	} else if (events.some((e) => e.type === "purchased" || e.type === "takeover")) {
		playSfx("credits");
	}
}

/**
 * Post-arrival landing resolution: runs once the flight choreography has
 * settled so rent transfers and dialogs never interrupt the flight beats.
 * Fee debts (fuel) and Black Hole decisions keep priority and skip this.
 */
export function settleLanding(): void {
	const game = state.game;
	if (game?.phase !== "rolling") {
		if (game) {
			state.stagedLog = game.log;
			persist();
		}
		return;
	}
	applyOutcome(resolveLanding(game));
}

/** Shared guard for landing-decision actions (M2/M3): phase + busy gate. */
export function landingAction(run: (game: GameState) => TurnOutcome): void {
	const game = state.game;
	if (!game || state.busy || game.phase !== "awaitingLandingAction") return;
	applyOutcome(run(game));
}

/** Shared guard for liquidation actions (M2). */
export function liquidationAction(run: (game: GameState) => TurnOutcome): void {
	const game = state.game;
	if (!game || state.busy || game.phase !== "awaitingLiquidation") return;
	applyOutcome(run(game));
}

/** Shared post-advance bookkeeping: handoff cue, dice reset, persistence. */
export function advanceTurn(prev: GameState, advanced: GameState): void {
	state.game = advanced;
	state.stagedLog = advanced.log;
	if (advanced.phase === "rolling" && advanced.currentPlayerIndex !== prev.currentPlayerIndex) {
		const next = advanced.players[advanced.currentPlayerIndex];
		// M6: AI pilots need no handoff veil — kick the controller instead so
		// the loop chains human → AI turns without a human click.
		if (next && next.controller === "ai") kickAiTurn();
		else if (next) signalHandoff(advanced.currentPlayerIndex);
	}
	resetDiceView();
	persist();
}

/**
 * Shared Black Hole escape flight (M2 fuel / M3 thrusters): resolves the
 * choice, holds the pre-resolution log during the break-orbit flight, then
 * settles the new landing exactly like the roll path.
 */
export async function runEscapeFlight(action: "fuel" | "thruster"): Promise<void> {
	const game = state.game;
	if (!game || state.busy || game.phase !== "awaitingBlackHoleChoice") return;
	if (action === "thruster" && (game.players[game.currentPlayerIndex]?.escapeThrusters ?? 0) <= 0) {
		return;
	}
	const prev = game;
	const outcome = resolveBlackHole(game, action);
	state.game = outcome.state;
	state.stagedLog = prev.log;
	state.lastEvents = outcome.events;
	state.busy = true;
	try {
		const playerId = prev.currentPlayerIndex;
		const roll = prev.lastRoll;
		const steps = roll ? roll.d1 + roll.d2 : 0;
		const prevPos = prev.players[playerId]?.pos ?? 14;
		await playFuelFlight(playerId, steps, prevPos);
	} finally {
		state.busy = false;
	}
	settleLanding();
}
