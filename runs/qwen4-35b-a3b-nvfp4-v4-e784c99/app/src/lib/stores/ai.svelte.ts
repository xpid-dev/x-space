/**
 * View-layer AI turn controller (M6, docs/7-milestone-ai-opponents.md §3).
 *
 * Drives AI seats through the *same* store actions a human uses (the
 * registered `AiTurnDriver` is the gameStore face), so persistence parity,
 * choreography, and dialog beats all come from the existing pipeline — the
 * loop never reimplements them. Decisions come from the pure engine policy
 * (`chooseAiAction`); this module only owns pacing, the control-lock flag,
 * and timer hygiene.
 *
 * Pacing budgets (docs/DESIGN-BRIEF.md §5): Normal spaces Roll → flight →
 * decision with readable 450–750ms pauses; Fast compresses beats to ~0.4×;
 * `prefers-reduced-motion` collapses pauses to 0ms while still yielding to
 * the event loop (instant stepping never skips engine resolution and never
 * starves the UI). The card reveal beat is presentation (the physical flip),
 * not AI pacing, so it stays fixed at both speeds.
 *
 * Hygiene: ONE loop, ONE generation token, ONE timer handle. `cancelAiTurn`
 * wakes any suspended beat (no stranded promises), and every kick site is
 * idempotent (`running` flag), so screen switches, resets, and resumes can
 * never orphan a timer or double-run a loop.
 */
import { type AiAction, chooseAiAction, chooseAiAuctionAction } from "$lib/engine/ai";
import { cursorBidderId } from "$lib/engine/auction";
import type { GameState } from "$lib/engine/types";
import { prefersReducedMotion } from "$lib/motion/capabilities";
import { type AiSpeed, loadAiSpeedPref, storeAiSpeedPref } from "./persistence";
import { state } from "./store-state.svelte";

/**
 * The gameStore face the loop drives. Registered by game.svelte.ts at boot
 * (dependency inversion — this module never imports the game store, so the
 * store↔controller edge stays one-way and cycle-free).
 */
export interface AiTurnDriver {
	roll(): Promise<void>;
	endTurn(): void;
	payFuel(): Promise<void>;
	useThruster(): Promise<void>;
	holdOrbit(): void;
	drawPendingCard(): void;
	acknowledgeCard(): Promise<void>;
	buy(): void;
	pass(): void;
	skipUpgrade(): void;
	build(tier: "outpost" | "starbase"): void;
	acceptTakeover(): void;
	declineTakeover(): void;
	mortgage(tile: number): void;
	sell(tile: number, tier: "outpost" | "starbase"): void;
	bankrupt(): void;
	// M7 market face (gameStore delegates to the market module).
	bid(amount: number): void;
	auctionDrop(): void;
	claimAuction(): void;
}

let driver: AiTurnDriver | null = null;
/** Generation token — bumped by cancel; suspends/wakes every pending beat. */
let aiSeq = 0;
let pendingTimer: ReturnType<typeof setTimeout> | null = null;
let pendingResolve: (() => void) | null = null;
/** True only around the controller's own store calls (the control-lock bypass). */
let acting = false;
let running = false;

/** Reactive internals — $state must anchor on a variable declaration. */
const aiState = $state<{ speed: AiSpeed }>({ speed: loadAiSpeedPref() ?? "normal" });

/** Read-only public face of the store (toggleAiSpeed is the sole writer). */
export const ai = {
	get speed(): AiSpeed {
		return aiState.speed;
	},
};

/**
 * Sole writer of the pacing preference. Read at each beat boundary — never
 * mid-beat — so toggling during a pause takes effect on the next beat with
 * no rescheduling races.
 */
export function toggleAiSpeed(): void {
	aiState.speed = aiState.speed === "fast" ? "normal" : "fast";
	storeAiSpeedPref(aiState.speed);
}

export function registerAiDriver(next: AiTurnDriver): void {
	driver = next;
}

/** Control-lock bypass: true only while the controller commits its own action. */
export function aiIsActing(): boolean {
	return acting;
}

/**
 * Reactive UI helper: true while an AI pilot holds command on the board.
 * Dialogs use it to render the "AI PILOT · DECIDING" spectator state and
 * lock human input for the duration of the turn.
 */
export function aiTurnActive(): boolean {
	const game = state.game;
	if (!game || state.screen !== "board") return false;
	return game.players[game.currentPlayerIndex]?.controller === "ai";
}

/** Normal-speed beat budgets (DESIGN-BRIEF §5: 450–750ms readable pauses). */
const PRE_ROLL_MS = 500;
const PRE_END_TURN_MS = 550;
const DECISION_MS = 600;
/** Card flip presentation (200ms anticipation + 640ms flip + margin). */
const CARD_REVEAL_MS = 900;
/** Busy-choreography polling slice (only reachable if an action leaves busy set). */
const BUSY_POLL_MS = 60;

function beatMs(base: number): number {
	if (prefersReducedMotion()) return 0;
	return aiState.speed === "fast" ? Math.round(base * 0.4) : base;
}

/** One timer-backed sleep; cancelAiTurn resolves it early (no stranded waits). */
function waitMs(ms: number): Promise<void> {
	return new Promise((resolve) => {
		pendingResolve = resolve;
		pendingTimer = setTimeout(() => {
			pendingTimer = null;
			pendingResolve = null;
			resolve();
		}, ms);
	});
}

async function beat(base: number, token: number): Promise<boolean> {
	await waitMs(beatMs(base));
	return token === aiSeq;
}

/** Fixed (speed-independent) presentation beat — used for the card reveal. */
async function fixedBeat(ms: number, token: number): Promise<boolean> {
	await waitMs(prefersReducedMotion() ? 0 : ms);
	return token === aiSeq;
}

/** Wraps a controller-driven store call so human guards stay locked around it. */
async function commit<T>(run: () => T): Promise<T> {
	acting = true;
	try {
		return await run();
	} finally {
		acting = false;
	}
}

/**
 * Stops the loop: bumps the generation, clears the pending timer, and wakes
 * any suspended beat so the async frame unwinds instead of leaking. Safe to
 * call at any time (idle loops are no-ops).
 */
export function cancelAiTurn(): void {
	aiSeq += 1;
	if (pendingTimer !== null) {
		clearTimeout(pendingTimer);
		pendingTimer = null;
	}
	if (pendingResolve !== null) {
		const resolve = pendingResolve;
		pendingResolve = null;
		resolve();
	}
	running = false;
	acting = false;
}

/**
 * Starts (or resumes) the AI loop when some seat owes the controller an
 * action — an AI pilot holding command, or an AI bid cursor inside an open
 * auction (M7). Idempotent: an already-running loop ignores the kick, and
 * every guard here is re-checked inside the loop, so kick sites can fire
 * liberally (startGame, resume, help close, turn advance, auction commits).
 */
export function kickAiTurn(): void {
	if (running || driver === null) return;
	if (state.screen !== "board" || state.game === null) return;
	if (state.game.phase === "gameOver") return;
	if (!aiNeedsAction()) return;
	running = true;
	const token = aiSeq;
	void runLoop(token).catch((error: unknown) => {
		// An AI action violating an engine invariant is a bug — surface it
		// loudly (the E2E zero-console-error gate is the tripwire) instead of
		// leaving the loop half-running.
		running = false;
		acting = false;
		throw error;
	});
}

async function yieldWhileBusy(token: number): Promise<boolean> {
	while (state.busy && token === aiSeq) {
		await waitMs(BUSY_POLL_MS);
	}
	return token === aiSeq;
}

/**
 * M7: true while some seat owes the controller an action — the active seat
 * is an AI pilot, or an open auction's cursor bid belongs to one (an
 * auction opened mid-human-turn still demands AI bidders clockwise).
 */
function aiNeedsAction(): boolean {
	const game = state.game;
	if (!game || state.screen !== "board" || game.phase === "gameOver") return false;
	if (game.phase === "awaitingAuction") {
		const bidderId = cursorBidderId(game);
		if (bidderId === null) return false;
		return game.players.find((p) => p.id === bidderId)?.controller === "ai";
	}
	const player = game.players[game.currentPlayerIndex];
	return Boolean(player && player.controller === "ai" && !player.bankrupt);
}

/**
 * M7 auction step: drives AI cursor seats through the engine's bidding
 * policy (chooseAiAuctionAction); yields to human bidders — the store
 * re-kicks the loop after their commit. False stops the loop.
 */
async function runAuctionStep(game: GameState, token: number): Promise<boolean> {
	const bidderId = cursorBidderId(game);
	if (bidderId === null) return false;
	const bidder = game.players.find((p) => p.id === bidderId);
	if (bidder?.controller !== "ai") return false;
	const action = chooseAiAuctionAction(game);
	if (action === null || action.kind !== "auction") return false;
	if (!(await beat(DECISION_MS, token))) return false;
	const d = driver;
	if (!d) return false;
	if (action.choice === "bid") await commit(() => d.bid(action.amount ?? 0));
	else if (action.choice === "claim") await commit(() => d.claimAuction());
	else await commit(() => d.auctionDrop());
	return true;
}

/** Maps one engine-policy action onto the driver; false aborts the loop. */
async function dispatchAction(action: AiAction, token: number): Promise<boolean> {
	const d = driver;
	if (!d) return false;
	switch (action.kind) {
		case "roll":
			await commit(() => d.roll());
			return true;
		case "endTurn":
			await commit(() => d.endTurn());
			return true;
		case "blackHole": {
			if (action.choice === "fuel") await commit(() => d.payFuel());
			else if (action.choice === "thruster") await commit(() => d.useThruster());
			else await commit(() => d.holdOrbit());
			return true;
		}
		case "card": {
			// Non-decision pacing beat: draw (the dialog effect may have drawn
			// first — idempotent), hold the flip presentation, then commit.
			await commit(() => d.drawPendingCard());
			if (!(await fixedBeat(CARD_REVEAL_MS, token))) return false;
			await commit(() => d.acknowledgeCard());
			return true;
		}
		case "landing": {
			switch (action.choice) {
				case "buy":
					await commit(() => d.buy());
					break;
				case "pass":
					await commit(() => d.pass());
					break;
				case "skipUpgrade":
					await commit(() => d.skipUpgrade());
					break;
				case "build": {
					const tier = action.tier ?? "outpost";
					await commit(() => d.build(tier));
					break;
				}
				case "acceptTakeover":
					await commit(() => d.acceptTakeover());
					break;
				case "declineTakeover":
					await commit(() => d.declineTakeover());
					break;
			}
			return true;
		}
		case "liquidation": {
			const move = action.move;
			if (move.kind === "sell") await commit(() => d.sell(move.tile, move.tier));
			else if (move.kind === "mortgage") await commit(() => d.mortgage(move.tile));
			else await commit(() => d.bankrupt());
			return true;
		}
		case "auction":
			// M7: auction steps run through runAuctionStep — chooseAiAction
			// rejects the awaitingAuction phase, so this case is unreachable.
			return true;
	}
	return true;
}

async function runLoop(token: number): Promise<void> {
	try {
		while (token === aiSeq) {
			const game = state.game;
			if (!game || state.screen !== "board" || game.phase === "gameOver") break;
			if (state.busy) {
				if (!(await yieldWhileBusy(token))) break;
				continue;
			}
			// M7: an open auction owns the loop while its cursor is an AI
			// bid — the active-seat check below must not break it.
			if (game.phase === "awaitingAuction") {
				if (!(await runAuctionStep(game, token))) break;
				continue;
			}
			const player = game.players[game.currentPlayerIndex];
			// Hand back to a human seat (or stop on elimination/bankruptcy).
			if (player?.controller !== "ai" || player.bankrupt) break;
			const action = chooseAiAction(game, Math.random);
			const base =
				action.kind === "roll"
					? PRE_ROLL_MS
					: action.kind === "endTurn"
						? PRE_END_TURN_MS
						: DECISION_MS;
			if (!(await beat(base, token))) break;
			if (!(await dispatchAction(action, token))) break;
		}
	} finally {
		// Only the live generation resets the shared flags — a superseded
		// loop must not clobber the replacement's state.
		if (token === aiSeq) {
			running = false;
			acting = false;
		}
	}
}
